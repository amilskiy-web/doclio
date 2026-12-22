/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readableFiles } from "./content.mjs";
import { edition } from "./edition/server.mjs";
import { related } from "./flow.mjs";
import { maintenance } from "./maintenance.mjs";
import { runtimeDatabase } from "./database.mjs";
import { install } from "./access.mjs";
import express from "express";
import { randomBytes, randomUUID, argon2, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { readSocial } from "./social.mjs";
const origin = process.env.PUBLIC_ORIGIN;
if (
  origin &&
  (!origin.startsWith("https://") ||
    new URL(origin).origin !== origin ||
    !process.env.SETUP_TOKEN ||
    process.env.SETUP_TOKEN.length < 24)
)
  throw Error("Проверьте PUBLIC_ORIGIN и SETUP_TOKEN");
const container = process.env.CONTAINER;
const db = await runtimeDatabase(edition.name);
const query = async (sql, ...args) => (await db.query(sql, args)).rows;
const backups = maintenance(db, query);
const hash = async (password, nonce) =>
  Buffer.from(
    await promisify(argon2)("argon2id", {
      message: password,
      nonce,
      parallelism: 1,
      tagLength: 32,
      memory: 19456,
      passes: 2,
    }),
  );
function check(ok, message = "Нет доступа", status = 403) {
  if (!ok) throw Object.assign(Error(message), { status });
}
async function account(b, admin) {
  check(
    typeof b.password === "string" &&
      b.password.length >= 10 &&
      b.name?.trim() &&
      b.login?.trim(),
    "Укажите имя, логин и пароль от 10 символов",
    400,
  );
  const salt = randomBytes(16),
    secret =
      salt.toString("hex") +
      ":" +
      (await hash(b.password, salt)).toString("hex");
  return [b.login.trim().toLowerCase(), b.name.trim(), secret, admin];
}
import { aiAction } from "./ai.mjs";
import { library } from "./library.mjs";
import { knowledgeService } from "./knowledge.mjs";
const knowledge = knowledgeService(query, check);

async function verify(password, secret) {
  if (typeof password !== "string") return false;
  const [salt, digest] = secret.split(":");
  return timingSafeEqual(
    await hash(password, Buffer.from(salt, "hex")),
    Buffer.from(digest, "hex"),
  );
}
const admin = install({ db, query, account, verify, check });
import {installAgents,keys} from "./agents.mjs";
const app = express();
installAgents(app,db,edition,origin);
if (origin) app.set("trust proxy", 1);
app.get("/healthz", async (req, res) => {
  await query("select 1");
  res.json({ ok: true });
});
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  );
  res.set("X-Content-Type-Options", "nosniff");
  if (
    req.method === "POST" &&
    (!req.is("application/json") ||
      req.get("origin") !== (origin || "http://" + req.get("host")))
  )
    return res.sendStatus(403);
  next();
});
app.use(express.static("dist"), express.json({ limit: "12mb" }));
app.use("/api", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  req.token = req.headers.cookie?.match(/(?:^|; )doclio=([a-f0-9]+)/)?.[1];
  [req.user] = await query(
    "select id,name,admin,must_change," +
      (edition.identityField ?? "false as domain") +
      " from people join sessions on person=id where token=$1 and expires>now() and not blocked",
    req.token,
  );
  if (req.user && edition.sessionAllowed && !edition.sessionAllowed(req.user))
    req.user = null;
  next();
});
app.get("/api/events", admin.stream);
app.get("/api/file/:id", async (req, res) => {
  check(req.user && !req.user.must_change);
  const [f] = await query(
    "select kind,data from uploads where id in (" + readableFiles + ")",
    req.user?.id,
    [req.params.id],
  );
  check(f);
  res.set("Cache-Control", "private, no-store").type(f.kind).send(f.data);
});
const attempts = new Map();
app.post("/api/:action", async (req, res) => {
  let {
    user: u,
    body: b,
    params: { action: a },
  } = req;
  const send = (x = {}) => res.json(x);
  if (a === "init" && !u)
    return send({
      requiresToken: !!origin,
      setup: !(await query("select 1 from people limit 1")).length,
    });
  if (a === "login" || a === "setup") {
    let list = (attempts.get(req.ip) || []).filter(
      (t) => Date.now() - t < 60000,
    );
    check(list.length < 12, "Повторите вход через минуту", 429);
    const attempt = Date.now();
    list.push(attempt);
    attempts.set(req.ip, list);
    if (a === "setup") {
      if (origin)
        check(
          b.setupToken === process.env.SETUP_TOKEN,
          "Проверьте код первого запуска",
        );
      const params = await account(b, true);
      const client = await db.connect();
      try {
        await client.query("begin");
        await client.query("lock table people in exclusive mode");
        check(!(await client.query("select 1 from people limit 1")).rowCount);
        const id = (
          await client.query(
            "insert into people(login,name,secret,admin) values($1,$2,$3,$4) returning id",
            params,
          )
        ).rows[0].id;
        const english = b.language === "en";
        const spaces = (
          await client.query(
            "insert into spaces(title) values($1),($2),($3) returning id",
            english ? ["Infrastructure","Development","Policies"] : ["Инфраструктура","Разработка","Регламенты"],
          )
        ).rows;
        for (const s of spaces)
          await client.query("insert into members values($1,$2,'owner')", [
            id,
            s.id,
          ]);
        const seeds = english ? [
          [0,"Operations","Service inventory", `Platform services, versions and owners by environment.

## Services

| Service | Environment | Version | Owner | Status |
| --- | --- | --- | --- | --- |
| billing-core | PROD | 4.2.1 | Irina Kovaleva | Online |
| billing-core | STAGE | 4.3.0 | Irina Kovaleva | Testing |
| API Gateway | PROD | 2.8.1 | Alex Lee | Online |
| event-worker | PROD | 1.5.0 | Sam Taylor | Maintenance |
| identity | PROD | 3.2.0 | Alex Lee | Online |
| notifications | STAGE | 1.9.1 | Sam Taylor | Testing |

## After deployment

Update the version and check service health after each release.`],
          [0,"Operations","Availability check","## Monitoring\n\n1. Open the monitoring dashboard.\n2. Check the last response time.\n3. Send the error code to the on-call engineer."],
          [0,"Architecture","Service architecture","## Request flow\n\nClient → API Gateway → billing-core → PostgreSQL"],
          [1,"API","Error codes","| Code | Description |\n| --- | --- |\n| ERR_502 | Service unavailable |"],
          [2,"","Documentation guidelines","## Team conventions\n\n- Credit the author of each change.\n- Check links before publishing."],
        ] : [
          [
            0,
            "Эксплуатация",
            "Реестр сервисов",
            "Сервисы платформы, версии и ответственные за каждое окружение.\n\n## Список сервисов\n\n" +
              readFileSync("sample.md", "utf8") +
              "\n\n## Обновление реестра\n\nПосле релиза укажите новую версию и проверьте статус сервиса.",
          ],
          [
            0,
            "Эксплуатация",
            "Проверка доступности",
            "## Мониторинг\n\n1. Откройте панель мониторинга.\n2. Проверьте время последнего ответа.\n3. Передайте код ошибки дежурному инженеру.",
          ],
          [
            0,
            "Архитектура",
            "Схема взаимодействия",
            "## Поток запросов\n\nКлиент → API Gateway → billing-core → PostgreSQL",
          ],
          [
            1,
            "API",
            "Коды ошибок",
            "| Код | Описание |\n| --- | --- |\n| ERR_502 | Сервис недоступен |",
          ],
          [
            2,
            "",
            "Ведение документации",
            "## Правила команды\n\n- Указывайте автора изменения.\n- Проверяйте ссылки перед публикацией.",
          ],
        ];
        for (let [i, folder, title, md] of seeds)
          await client.query(
            "insert into pages(id,space,folder,rev,versions) values($1,$2,$3,1,$4)",
            [
              randomUUID(),
              spaces[i].id,
              folder,
              JSON.stringify([
                {
                  title,
                  md,
                  by: b.name,
                  author: id,
                  date: new Date(),
                  note: english ? "Sample document" : "Демонстрационный документ",
                },
              ]),
            ],
          );
        await client.query("commit");
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    }
    const [p] = await query(
      "select * from people where login=$1",
      b.login.trim().toLowerCase(),
    );
    check(
      p &&
        !p.blocked &&
        (await (edition.authenticate
          ? edition.authenticate(p, b.password, verify)
          : verify(b.password, p.secret))),
      "Проверьте логин и пароль",
    );
    const token = randomBytes(32).toString("hex");
    await query(
      "insert into sessions select $1,id,now()+interval '12 hours' from people where id=$2 and not blocked and secret=$3",
      token,
      p.id,
      p.secret,
    );
    const recent = attempts.get(req.ip);
    const at = recent.indexOf(attempt);
    if (at >= 0) recent.splice(at, 1);
    res.cookie("doclio", token, {
      httpOnly: true,
      secure: !!origin,
      sameSite: "strict",
    });
    return send();
  }
  check(u, "Войдите снова", 401);
  if (a === "logout") {
    await query("delete from sessions where token=$1", req.token);
    res.clearCookie("doclio", {
      secure: !!origin,
      httpOnly: true,
      sameSite: "strict",
    });
    return send();
  }
  if (u.must_change && a === "init")
    return send({ user: u, spaces: [], docs: [] });
  check(
    !u.must_change || a === "password",
    "Сначала измените временный пароль",
  );
  if(["agentList","agentCreate","agentUpdate","agentRevoke"].includes(a))return send(await keys(db,a,b,u,req.token));
  if (a.startsWith("backup")) {
    check(u.admin);
    return send(await backups(a, b, u.id));
  }
  if (a === "badges" && u.admin) {
    const stats = await readSocial(a, b, u, query, check);
    const [last] = await query(
      "select problem from maintenance_jobs where finished is not null order by finished desc limit 1",
    );
    return send({ ...stats, backupProblem: last?.problem || null });
  }
  if (
    [
      "knowledge",
      "chatList",
      "chatRead",
      "chatDelete",
      "indexStatus",
      "writer",
      "writerOptions",
    ].includes(a)
  ) {
    const cancel = new AbortController();
    res.once("close", () => cancel.abort());
    let heartbeat;
    try {
      const push =
        b.stream === true &&
        ((a === "knowledge" && b.chat === true) ||
          (a === "writer" && b.published === true && b.kind === "summary"))
          ? (frame) => {
              if (!res.headersSent)
                res.set({
                  "Content-Type": "application/x-ndjson; charset=utf-8",
                  "Cache-Control": "no-store, no-transform",
                  "X-Accel-Buffering": "no",
                });
              res.write(JSON.stringify(frame) + "\n");
            }
          : null;
      if (push)
        heartbeat = setInterval(() => {
          if (!cancel.signal.aborted) push({ heartbeat: true });
        }, 20000);
      const result = await knowledge(a, b, u, req.token, cancel.signal, push);
      if (!push) return send(result);
      push({ result });
      return res.end();
    } catch (e) {
      if (res.headersSent && !cancel.signal.aborted)
        return res.end(
          JSON.stringify({
            error: e.status ? e.message : "Не удалось завершить ответ",
            status: e.status || 500,
          }) + "\n",
        );
      if (!cancel.signal.aborted) throw e;
      return;
    } finally {
      clearInterval(heartbeat);
    }
  }
  if (["aiSettings", "aiSave", "aiModels", "aiProbe"].includes(a))
    return send(await aiAction(a, b, u, query, check));
  if (a === "init" || a === "scope") {
    const spaces = await query(
      "select id,title,icon,role" +
        (edition.spaceFields ?? "") +
        " from spaces join rights on space=id where person=$1 order by id",
      u.id,
    );
    const folders = await query(
      "select space,path from folders join rights using(space) where person=$1 order by space,path",
      u.id,
    );
    const runtime = await edition.runtime?.(query);
    if (a === "scope")
      return send({
        id: u.id,
        runtime,
        spaces,
        folders,
        index: (
          await query(
            "select id,rev,folder,space,trash from pages join rights using(space) where person=$1 and (not trash or role='owner') order by id",
            u.id,
          )
        ).map((d) => [d.id, d.rev, d.folder, d.space, d.trash]),
      });
    const docs = await query(
      "select id,space,folder,rev,trash,meta as v from pages join catalogue using(id) join rights using(space) where person=$1 and (not trash or role='owner') order by id",
      u.id,
    );
    return send({
      user: u,
      runtime,
      spaces,
      folders,
      docs,
      edition: edition.name,
      ...edition.clientOptions,
    });
  }
  if (a === "related") return send(await related(b, u, query));
  if (edition.readActions?.includes(a))
    return send(await edition.read(a, b, u, query, check));
  if (a === "page" && b.view === true && edition.recordView) {
    const d = await library(a, b, u.id, query, check);
    await edition.recordView(query, d, u);
    return send(d);
  }
  if (["search", "page", "drafts", "resume"].includes(a))
    return send(await library(a, b, u.id, query, check));
  if (["alerts", "badges", "discussion", "templates"].includes(a))
    return send(await readSocial(a, b, u, query, check));
  if (a === "audit") {
    check(u.admin);
    return send(
      await query(
        "select e.*,p.name from events e join people p on p.id=e.actor order by e.id desc limit 300",
      ),
    );
  }
  if (a === "directory" || a === "users") {
    const global = a === "users";
    if (global) check(u.admin);
    else
      check(
        (
          await query(
            "select 1 from rights where person=$1 and space=$2 and role='owner'",
            u.id,
            b.space,
          )
        ).length,
      );
    const sid = global ? null : b.space;
    const people = await query(
      "select id,name,login,admin,blocked,must_change," +
        (edition.identityField ?? "false as domain") +
        ",(select json_object_agg(space,role) from members where person=people.id and ($1::int is null or space=$1)) roles from people order by id",
      sid,
    );
    if (global) return send(people);
    const teams = await query(
      "select id,title,array(select person from roster where team=id) people,(select role from grants_team where team=id and space=$1) role from teams order by title",
      sid,
    );
    return send({ people, teams });
  }
  if (a === "teams") {
    check(u.admin);
    return send(
      await query(
        "select id,title,array(select person from roster where team=id) people from teams order by title",
      ),
    );
  }
  if (!["convert", "upload", "history"].includes(a))
    return send(await admin.run(a, b, u, req.token));
  check(
    (
      await query(
        "select 1 from rights where person=$1 and space=$2 and role in ('editor','owner')",
        u.id,
        b.space,
      )
    ).length,
  );
  if (a === "convert") {
    const { importDocument } = await import("./import-worker.mjs");
    let info;
    let md;
    try {
      info = await importDocument(b.ext, b.data);
      md = info.md;
    } catch (e) {
      check(
        false,
        /^[А-ЯЁ]/.test(e.message)
          ? e.message
          : "Не удалось прочитать файл. Проверьте формат и защиту паролем.",
        400,
      );
    }
    check(md?.trim(), "Файл не содержит доступного текста или таблиц", 400);
    check(
      Buffer.byteLength(md) < 2500000,
      "Результат слишком большой. Разделите файл.",
      400,
    );
    return send({ md, hasMerges: !!info.hasMerges, warnings: info.warnings });
  }
  if (a === "upload") {
    check(
      typeof b.data === "string" &&
        Buffer.byteLength(b.data, "base64") <= 8000000,
      "Размер файла превышает 8 МБ",
      400,
    );
    const id = randomUUID();
    await query(
      "insert into uploads(id,space,kind,data,uploader) values($1,$2,$3,$4,$5)",
      id,
      b.space,
      ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(b.type)
        ? b.type
        : "application/octet-stream",
      Buffer.from(b.data, "base64"),
      u.id,
    );
    return send({ id });
  }
  if (a === "history")
    return send(
      (
        await query(
          "select versions from pages join rights using(space) where id=$1 and space=$2 and person=$3 and role<>'reader' and not trash",
          b.id,
          b.space,
          u.id,
        )
      )[0]?.versions || [],
    );
});
app.use((e, req, res, next) => {
  if (!e.status) console.error(e.message);
  res.status(e.status || 500).json({
    error:
      e.code === "23505"
        ? "Такой логин или название уже используется"
        : e.status
          ? e.message
          : "Ошибка сервера",
  });
});
app.listen(
  process.env.TEST_DB ? 4177 : 4176,
  container ? "0.0.0.0" : "127.0.0.1",
  () =>
    console.log(
      "Doclio http://127.0.0.1:" + (process.env.TEST_DB ? 4177 : 4176),
    ),
);
