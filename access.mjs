/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { inspectContent, fileRefs, readableFiles } from "./content.mjs";
import { edition } from "./edition/server.mjs";
import { indexLinks } from "./flow.mjs";
import { announce, changeSocial } from "./social.mjs";
import { randomUUID } from "node:crypto";
export const schema = `
alter table people add column if not exists blocked boolean not null default false, add column if not exists must_change boolean not null default false;
create table if not exists teams(id serial primary key,title text unique not null);
create table if not exists roster(team int references teams on delete cascade,person int references people,primary key(team,person));
create table if not exists grants_team(team int references teams on delete cascade,space int references spaces,role text not null,primary key(team,space));
create table if not exists folders(space int references spaces,path text,primary key(space,path));
create table if not exists events(id bigserial primary key,created timestamptz default now(),actor int references people,action text not null,detail jsonb);
create or replace view rights as
select person,space,(array['reader','editor','owner'])[max(case role when 'owner' then 3 when 'editor' then 2 else 1 end)] role from
(select person,space,role from members union all select person,space,role from grants_team join roster using(team)) a
group by person,space;
update members m set role='owner' from people p where p.id=m.person and p.admin and m.role='editor' and not exists(select 1 from rights x where x.space=m.space and x.role='owner');
create or replace function register_path() returns trigger language plpgsql as $$
declare part text; parent text:='';
begin
foreach part in array string_to_array(coalesce(new.folder,''),'/') loop
if part<>'' then
parent:=concat_ws('/',nullif(parent,''),part);
insert into folders values(new.space,parent) on conflict do nothing;
end if;
end loop;
return new;end $$;
create or replace trigger path_registered after insert or update of folder on pages for each row execute function register_path();
update pages p set folder=folder where folder<>'' and not exists(select 1 from folders f where f.space=p.space and f.path=p.folder);
`;

export function folderPath(raw) {
  const parts = String(raw ?? "")
    .split("/")
    .map((x) => x.trim())
    .filter(Boolean);
  if (
    parts.some((x) => x === "." || x === ".." || x.length > 120) ||
    Buffer.byteLength(parts.join("/")) > 1800
  )
    throw Object.assign(Error("Некорректное имя или слишком длинный путь"), {
      status: 400,
    });
  return parts.join("/");
}
export function install({ db, query, account, verify, check }) {
  const clients = new Set();
  function notify() {
    for (const res of clients) res.write("data: refresh\n\n");
  }
  function stream(req, res) {
    check(req.user);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    res.write("data: refresh\n\n");
    clients.add(res);
    const timer = setInterval(() => res.write("data: refresh\n\n"), 30000);
    res.on("close", () => {
      clients.delete(res);
      clearInterval(timer);
    });
  }
  async function run(a, b, u, token) {
    const client = await db.connect();
    const sql = async (q, ...args) => (await client.query(q, args)).rows;
    const event = (action, detail) =>
      sql(
        "insert into events(actor,action,detail) values($1,$2,$3)",
        u.id,
        action,
        JSON.stringify(detail),
      );
    const role = async (space) =>
      (
        await sql(
          "select role from rights where person=$1 and space=$2",
          u.id,
          space,
        )
      )[0]?.role;
    const allow = async (space, owner = false) => {
      const r = await role(space);
      check(r === "owner" || (!owner && r === "editor"));
      return r;
    };
    const assign = async (person, r, group = false) => {
      check(
        ["reader", "editor", "owner", ""].includes(r),
        "Неизвестная роль",
        400,
      );
      const table = group ? "grants_team" : "members",
        col = group ? "team" : "person";
      if (r)
        await sql(
          "insert into " +
            table +
            " values($1,$2,$3) on conflict(" +
            col +
            ",space) do update set role=$3",
          person,
          b.space,
          r,
        );
      else
        await sql(
          "delete from " + table + " where " + col + "=$1 and space=$2",
          person,
          b.space,
        );
      await event("Права доступа", {
        space: b.space,
        [col]: +person,
        role: r || "нет",
      });
    };
    let result = {};
    try {
      await sql("begin");
      await sql("select pg_advisory_xact_lock(783721)");
      check(
        (
          await sql(
            "select 1 from sessions join people on id=person where token=$1 and person=$2 and not blocked and expires>now()",
            token,
            u.id,
          )
        ).length,
        "Войдите снова",
        401,
      );
      // Preserve attribution across manual saves. Never trust a client-supplied agent name.
      let agentName;
      const extensionPublish = edition.isPublication?.(a);
      if (["draft", "discard", "save"].includes(a) || extensionPublish) {
        const key = a === "discard" ? b.key : b.draftId;
        if (key) {
          const [saved] = await sql(
            "select space,page,data->>'agentName' agent,(data->>'draftRev')::int as version from drafts where person=$1 and key=$2 for update",
            u.id,
            key,
          );
          agentName = saved?.agent;
          const expected = b.draftRev ?? 0;
          check(
            Number.isSafeInteger(expected) && expected >= 0,
            "Некорректная ревизия черновика",
            400,
          );
          check(
            (saved?.version ?? 0) === expected &&
              (!saved ||
                a === "discard" ||
                (saved.space === b.space && saved.page === (b.id || null))),
            "Черновик изменён или удалён в другой вкладке",
            409,
          );
        }
      }
      const action = await edition.beforeWrite?.(a, b, u, sql, check, event);
      if (action?.publication) {
        b = action.publication;
        a = "save";
      }
      if (action?.handled) {
        result = {};
      } else if (
        [
          "seen",
          "watch",
          "comment",
          "resolve",
          "template",
          "removeTemplate",
        ].includes(a)
      ) {
        result = await changeSocial(a, b, u, sql, check);
      } else if (a === "password" || a === "reset") {
        const own = a === "password";
        check(own || (u.admin && b.person !== u.id));
        const person = own ? u.id : b.person;
        const [p] = await sql(
          "select * from people where id=$1 for update",
          person,
        );
        check(p);
        edition.checkPassword?.(p, check);
        if (own)
          check(
            await verify(b.current, p.secret),
            "Неверный текущий пароль",
            400,
          );
        const [, , secret] = await account(
          { ...b, name: p.name, login: p.login },
          p.admin,
        );
        check(
          !(await verify(b.password, p.secret)),
          "Новый пароль должен отличаться от предыдущего",
          400,
        );
        await sql(
          "update people set secret=$1,must_change=$2 where id=$3",
          secret,
          !own,
          person,
        );
        await sql(
          "delete from sessions where person=$1 and token<>$2",
          person,
          own ? token : "",
        );
        await sql("update agent_keys set revoked=now() where person=$1 and revoked is null",person);
        await event(own ? "Смена пароля" : "Сброс пароля", { person });
      } else if (a === "block") {
        check(u.admin && u.id !== b.person && typeof b.blocked === "boolean");
        check(
          (
            await sql(
              "update people set blocked=$1 where id=$2 returning id",
              b.blocked,
              b.person,
            )
          ).length,
        );
        await sql("delete from sessions where person=$1", b.person);
        if(b.blocked)await sql("update agent_keys set revoked=now() where person=$1 and revoked is null",b.person);
        await event(b.blocked ? "Блокировка" : "Разблокировка", {
          person: b.person,
        });
      } else if (a === "user") {
        check(u.admin);
        const [p] = await sql(
          "insert into people(login,name,secret,admin,must_change) values($1,$2,$3,$4,true) returning id",
          ...(await account(b, false)),
        );
        await event("Создание пользователя", { person: p.id });
      } else if (a === "deleteTeam") {
        check(u.admin);
        const [old] = await sql(
          "delete from teams where id=$1 returning title",
          b.id,
        );
        check(old, "Группа уже удалена", 409);
        await event("Удаление группы", { team: b.id, title: old.title });
      } else if (a === "team") {
        check(
          u.admin && b.title?.trim() && Array.isArray(b.people),
          "Укажите название группы",
          400,
        );
        const [team] = b.id
          ? await sql(
              "update teams set title=$1 where id=$2 returning id",
              b.title.trim(),
              b.id,
            )
          : await sql(
              "insert into teams(title) values($1) returning id",
              b.title.trim(),
            );
        check(team);
        await sql("delete from roster where team=$1", team.id);
        await sql("insert into roster select $1,unnest($2::int[])", team.id, [
          ...new Set(b.people),
        ]);
        await event("Состав группы", {
          team: team.id,
          title: b.title,
          people: b.people,
        });
        result = team;
      } else if (a === "space") {
        check(u.admin && b.title?.trim());
        const [s] = await sql(
          "insert into spaces(title) values($1) returning id",
          b.title.trim(),
        );
        await sql("insert into members values($1,$2,'owner')", u.id, s.id);
        await event("Создание пространства", { space: s.id, title: b.title });
        result = s;
      } else if (a === "settings" || a === "role") {
        if (a === "settings") {
          await allow(b.space, true);
          check(
            b.title?.trim() &&
              Number.isInteger(b.icon) &&
              b.icon >= 0 &&
              b.icon < 9,
            "Проверьте название и значок",
            400,
          );
          await sql(
            "update spaces set title=$1, icon=$2 where id=$3",
            b.title.trim(),
            b.icon,
            b.space,
          );
          await edition.spaceSettings?.(sql, b, check);
          for (const [person, r] of Object.entries(b.roles || {}))
            await assign(person, r);
          for (const [team, r] of Object.entries(b.groups || {}))
            await assign(team, r, true);
          await event("Настройки пространства", {
            space: b.space,
            title: b.title,
          });
        } else {
          check(u.admin);
          await assign(b.person, b.role);
        }
      } else if (a === "folder") {
        await allow(b.space);
        const old = folderPath(b.old),
          path = folderPath(b.path);
        check(b.remove ? !!old : !!path, "Укажите название папки", 400);
        await sql("lock table pages in share row exclusive mode");
        const paths = (
          await sql("select path from folders where space=$1", b.space)
        ).map((f) => f.path);
        if (old)
          check(
            paths.includes(old),
            "Папка не найдена. Обновите страницу.",
            409,
          );
        if (b.remove) {
          check(
            !paths.some((p) => p.startsWith(old + "/")) &&
              !(
                await sql(
                  "select 1 from pages where space=$1 and folder=$2 limit 1",
                  b.space,
                  old,
                )
              ).length,
            "Папка содержит документы, вложенные папки или страницы в корзине",
            409,
          );
          await sql(
            "delete from folders where space=$1 and path=$2",
            b.space,
            old,
          );
        } else {
          check(!paths.includes(path), "Папка уже существует", 409);
          check(
            !old || !path.startsWith(old + "/"),
            "Нельзя перенести папку внутрь себя",
            409,
          );
          const parts = path.split("/");
          for (let i = 1; i < parts.length; i++)
            await sql(
              "insert into folders values($1,$2) on conflict do nothing",
              b.space,
              parts.slice(0, i).join("/"),
            );
          if (old) {
            for (const child of paths.filter((p) => p.startsWith(old + "/")))
              folderPath(path + child.slice(old.length));
            await sql(
              "update folders set path=$3||substr(path,length($2)+1) where space=$1 and (path=$2 or starts_with(path,$2||'/'))",
              b.space,
              old,
              path,
            );
            await sql(
              "update pages set folder=$3||substr(folder,length($2)+1) where space=$1 and (folder=$2 or starts_with(folder,$2||'/'))",
              b.space,
              old,
              path,
            );
          } else await sql("insert into folders values($1,$2)", b.space, path);
        }
        await event(
          b.remove
            ? "Удаление папки"
            : old
              ? "Перенос папки"
              : "Создание папки",
          { space: b.space, old, path },
        );
      } else if (a === "relocate" || a === "move") {
        check(a === "relocate", "Перенос между пространствами отключён");
        await allow(b.space);
        const path = folderPath(b.folder);
        const [m] = await sql(
          "update pages set folder=$1 where id=$2 and space=$3 and rev=$4 and not trash returning id",
          path,
          b.id,
          b.space,
          b.rev,
        );
        check(m, "Перенос недоступен. Проверьте версию.", 409);
        await event("Перемещение документа", {
          id: b.id,
          from: b.space,
          space: b.space,
          path,
        });
      } else if (a === "trash") {
        await allow(b.space, !b.trash);
        check(
          (
            await sql(
              "update pages set trash=$3 where id=$1 and space=$2 returning id",
              b.id,
              b.space,
              b.trash,
            )
          ).length,
        );
        await event(b.trash ? "Удаление в корзину" : "Возврат из корзины", {
          space: b.space,
          id: b.id,
        });
      } else if (a === "discard") {
        await sql("delete from drafts where person=$1 and key=$2", u.id, b.key);
      } else if (a === "draft") {
        await allow(b.space);
        if (b.id)
          check(
            (
              await sql(
                "select id from pages where space=$1 and id=$2 and not trash",
                b.space,
                b.id,
              )
            ).length,
          );
        const {
          id,
          space,
          folder,
          baseFolder,
          title,
          md,
          rev,
          note,
          tags,
          columnSizes,
          source,
          format,
          hasMerges,
          draftId,
        } = b;
        check(typeof md === "string" && typeof title === "string" && draftId);
        await sql(
          "insert into drafts(person,space,key,page,data) values($1,$2,$3,$4,$5) on conflict(person,key) do update set updated=now(),data=excluded.data where drafts.space=excluded.space and drafts.page is not distinct from excluded.page",
          u.id,
          space,
          draftId,
          id || null,
          JSON.stringify({
            id,
            space,
            folder,
            baseFolder,
            title,
            md,
            rev,
            note,
            tags,
            columnSizes,
            source,
            format,
            hasMerges,
            agentName,
            warnings: b.warnings,
            draftRev: (b.draftRev ?? 0) + 1,
            draftId,
          }),
        );
        await sql("delete from agent_drafts where key=$1 and agent in (select id from agent_keys where person=$2)",draftId,u.id);
        result = { draftRev: (b.draftRev ?? 0) + 1 };
      } else if (a === "save" || extensionPublish) {
        const permission = await allow(b.space);
        await edition.checkPublication?.(a, b, permission, sql, check);
        check(
          b.title?.trim() && typeof b.md === "string",
          "Укажите название",
          400,
        );
        const tags = [
          ...new Set(
            (Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(","))
              .map((t) => String(t).trim())
              .filter(Boolean),
          ),
        ];
        check(
          tags.length <= 24 && tags.every((t) => t.length <= 64),
          "До 24 тегов по 64 символа",
          400,
        );
        check(
          b.title.length <= 1000 &&
            (!b.note || (typeof b.note === "string" && b.note.length <= 2000)),
          "Слишком длинное название или комментарий",
          400,
        );
        const v = {
          tags,
          title: b.title.trim(),
          md: b.md,
          note: b.note,
          source: b.source,
          author: u.id,
          agentName,
          by: u.name,
          ...action?.metadata,
          date: new Date(),
        };
        check(
          Buffer.byteLength(b.md) <= 2500000,
          "Слишком большой документ",
          400,
        );
        const files = inspectContent(b.md, check);
        if (files.length) {
          const allowed = await sql(
            readableFiles + " and f.space=$3",
            v.author,
            files,
            b.space,
          );
          check(
            allowed.length === files.length,
            "Вложение недоступно в этом пространстве",
          );
        }
        const path = folderPath(b.folder);
        if (extensionPublish) {
          result = await edition.publish(sql, b, v, path, u, check, event);
        } else {
          const id = b.rev ? b.id : randomUUID();
          if (b.rev) {
            const [prev] = await sql(
              "select rev,folder,versions->-1 as v from pages where id=$1 and space=$2 and not trash for update",
              id,
              b.space,
            );
            check(
              prev &&
                prev.rev === b.rev &&
                (b.baseFolder === undefined || prev.folder === b.baseFolder),
              "Версия или папка изменилась. Скачайте правку и откройте актуальную страницу.",
              409,
            );
            if (prev.folder !== path)
              await event("Перемещение документа", {
                id,
                space: b.space,
                old: prev.folder,
                path,
              });
            const same =
              prev.v.title === v.title &&
              prev.v.md === v.md &&
              JSON.stringify(prev.v.tags || []) === JSON.stringify(tags) &&
              !b.restore;
            if (same)
              await sql("update pages set folder=$2 where id=$1", id, path);
            else
              await sql(
                "update pages set folder=$2,rev=rev+1,versions=versions||$3::jsonb where id=$1",
                id,
                path,
                JSON.stringify([v]),
              );
            if (!same) await announce(sql, id, b.space, u.id, "Новая версия");
            result = { id, unchanged: same };
          } else {
            await sql(
              "insert into pages(id,space,folder,rev,versions) values($1,$2,$3,1,$4)",
              id,
              b.space,
              path,
              JSON.stringify([v]),
            );
            result = { id };
          }
          if (!result.unchanged) {
            await indexLinks(sql, id, v.md);
            await fileRefs(sql, id, (b.rev || 0) + 1, files);
          }
          await action?.afterSave?.(id);
          if (b.draftId)
            await sql(
              "delete from drafts where person=$1 and key=$2 and space=$3",
              u.id,
              b.draftId,
              b.space,
            );
        }
      } else check(false);
      if (["block", "role", "team", "deleteTeam", "settings"].includes(a)) {
        const missing = await sql(
          "select title from spaces s where not s.archived_guide and not exists(select 1 from rights r join people p on p.id=r.person where r.space=s.id and r.role='owner' and not p.blocked) limit 1",
        );
        check(
          !missing.length,
          "Назначьте другого активного владельца пространства «" +
            missing[0]?.title +
            "»",
          409,
        );
      }
      await sql("commit");
      if (!["draft", "discard"].includes(a)) notify();
      return result;
    } catch (e) {
      await sql("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
  return { run, stream, notify };
}
