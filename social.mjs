/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { edition } from "./edition/server.mjs";
export const socialSchema = `
create table if not exists discussion(id serial primary key,page uuid references pages on delete cascade,space int references spaces,author int references people,parent int references discussion,body text not null,quote text,rev int,closed boolean default false,created timestamptz default now());
create index if not exists discussion_page on discussion(page,space);
create table if not exists watching(page uuid references pages on delete cascade,space int references spaces,person int references people,primary key(page,space,person));
create table if not exists inbox(id serial primary key,page uuid references pages on delete cascade,space int references spaces,person int references people,actor int references people,kind text,thread int references discussion,seen boolean default false,created timestamptz default now());
create index if not exists inbox_person on inbox(person,id desc);
create table if not exists blueprints(id serial primary key,space int references spaces,title text not null,md text not null,tags text,unique(space,title));
`;
const visible =
  " from inbox i join pages p on p.id=i.page and p.space=i.space join rights r on r.space=i.space and r.person=i.person where i.person=$1 and not p.trash";
export async function readSocial(a, b, u, query, check) {
  if (a === "alerts")
    return query(
      "select i.id,i.kind,i.page,i.seen,i.thread,i.created,(select name from people where id=i.actor) actor,(select meta->>'title' from catalogue where id=p.id) title" +
        visible +
        " order by i.seen,i.id desc limit 100",
      u.id,
    );
  if (a === "badges")
    return (
      await query(
        "select count(*)::int unread" +
          (edition.badgeFields ?? "") +
          "" +
          visible +
          " and not i.seen",
        u.id,
      )
    )[0];
  if (a === "templates")
    return query(
      "select id,title,md,tags from blueprints join rights using(space) where person=$1 and space=$2 and role<>'reader' order by title",
      u.id,
      b.space,
    );
  const [info] = await query(
    "select p.space,p.rev,role,exists(select 1 from watching w where w.page=p.id and w.space=p.space and w.person=$1) watching from pages p join rights using(space) where p.id=$2 and person=$1 and not trash",
    u.id,
    b.id,
  );
  check(info);
  const rows = await query(
    "select d.*,p.name from discussion d join people p on p.id=d.author join rights r on r.space=d.space and r.person=$3 join pages g on g.id=d.page and g.space=d.space and not g.trash where d.page=$1 and d.space=$2 order by d.id",
    b.id,
    info.space,
    u.id,
  );
  return { ...info, rows };
}
export async function announce(
  sql,
  id,
  space,
  actor,
  kind,
  thread = null,
  participants = [],
  mentions = [],
) {
  await sql(
    `insert into inbox(page,space,person,actor,kind,thread)
select $1,$2,r.person,$3,case when lower(p.login)=any($7::text[]) then 'Упоминание' else $4 end,$5
from rights r join people p on p.id=r.person
where r.space=$2 and not p.blocked and r.person<>$3 and
(r.person=any($6::int[]) or lower(p.login)=any($7::text[]) or
exists(select 1 from watching w where w.page=$1 and w.space=$2 and w.person=r.person))`,
    id,
    space,
    actor,
    kind,
    thread,
    participants,
    mentions,
  );
}
export async function changeSocial(a, b, u, sql, check) {
  if (a === "seen") {
    check(b.all === true || Number.isInteger(b.alert));
    await sql(
      "update inbox set seen=true where person=$1 and ($2::boolean or id=$3)",
      u.id,
      b.all === true,
      b.alert || null,
    );
    return {};
  }
  if (a === "template" || a === "removeTemplate") {
    check(
      (
        await sql(
          "select 1 from rights where space=$1 and person=$2 and role='owner'",
          b.space,
          u.id,
        )
      ).length,
    );
    if (a === "removeTemplate")
      await sql(
        "delete from blueprints where id=$1 and space=$2",
        b.template,
        b.space,
      );
    else {
      check(
        typeof b.title === "string" &&
          b.title.trim() &&
          b.title.length <= 100 &&
          typeof b.md === "string" &&
          b.md.trim() &&
          typeof b.tags === "string",
        "Укажите имя и содержимое шаблона",
        400,
      );
      await sql(
        "insert into blueprints(space,title,md,tags) values($1,$2,$3,$4)",
        b.space,
        b.title.trim(),
        b.md,
        b.tags,
      );
    }
    return {};
  }
  const [p] = await sql(
    "select p.space,p.rev,role,(c.meta->>'author')::int author from pages p join rights using(space) join catalogue c on c.id=p.id where p.id=$1 and person=$2 and not trash",
    b.id,
    u.id,
  );
  check(p && p.space === b.space);
  if (a === "watch") {
    check(typeof b.on === "boolean");
    await sql(
      b.on
        ? "insert into watching values($1,$2,$3) on conflict do nothing"
        : "delete from watching where page=$1 and space=$2 and person=$3",
      b.id,
      p.space,
      u.id,
    );
    return {};
  }
  check(p.role !== "reader");
  let root;
  if (b.parent || a === "resolve") {
    [root] = await sql(
      "select * from discussion where page=$1 and space=$2 and id=$3 and parent is null",
      b.id,
      p.space,
      b.parent,
    );
    check(root, "Обсуждение не найдено", 404);
  }
  if (a === "resolve") {
    check(typeof b.closed === "boolean");
    await sql("update discussion set closed=$2 where id=$1", root.id, b.closed);
    await announce(
      sql,
      b.id,
      p.space,
      u.id,
      b.closed ? "Обсуждение закрыто" : "Обсуждение открыто",
      root.id,
      [root.author],
    );
    return {};
  }
  check(!root?.closed, "Обсуждение закрыто", 409);
  check(
    typeof b.body === "string" &&
      b.body.trim() &&
      b.body.length <= 4000 &&
      typeof (b.quote ?? "") === "string" &&
      (b.quote || "").length <= 600,
    "Введите комментарий до 4000 символов",
    400,
  );
  check(
    p.rev === b.rev,
    "Документ обновился. Откройте комментарии заново.",
    409,
  );
  const [row] = await sql(
    "insert into discussion(page,space,author,parent,body,quote,rev) values($1,$2,$3,$4,$5,$6,$7) returning id",
    b.id,
    p.space,
    u.id,
    root?.id,
    b.body.trim(),
    root ? null : b.quote,
    p.rev,
  );
  const mentions = [...b.body.matchAll(/(?:^|\s)@([\p{L}\p{N}_.@-]+)/gu)].map(
    (m) => m[1].replace(/\.+$/, "").toLowerCase(),
  );
  const participants = root
    ? (
        await sql(
          "select distinct author from discussion where parent=$1 or id=$1",
          root.id,
        )
      ).map((x) => x.author)
    : [p.author];
  await announce(
    sql,
    b.id,
    p.space,
    u.id,
    root ? "Ответ" : "Комментарий",
    root?.id || row.id,
    participants,
    mentions,
  );
  return row;
}
