/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Pool } from "pg";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const host = {
  host: "127.0.0.1",
  port: 5487,
  user: "postgres",
  password: process.env.DB_PASSWORD,
};
const db = new Pool({ ...host, database: "postgres" });
const name = "search_checks_" + Date.now();
await db.query("create database " + name);
const test = new Pool({ ...host, database: name });
const server = spawn(process.execPath, ["tests/boot.mjs"], {
  env: { ...process.env, TEST_DB: name },
});
server.stderr.pipe(process.stderr);
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Не удалось запустить тестовый сервер");
    }),
  ]);
  await test.query(`
insert into people(login,name,admin) select 'test'||i,'Сотрудник '||i,false from generate_series(1,200) i;
insert into spaces(title) select 'Проект '||i from generate_series(1,10)i;
insert into members select p.id,s.id,'reader' from people p cross join spaces s;
insert into pages(id,space,folder,rev,versions)
select gen_random_uuid(),1+i%10,'ИТ',1,jsonb_build_array(jsonb_build_object(
'title','Инструкция '||i,'author',1+i%200,'by','Тест','date',now()-i*interval '1 minute','tags',jsonb_build_array('тег'||i%40),
'md',E'## Проверка\n\nНастройки сервера '||i||E'\n\n| Код | Адрес |\n|---|---|\n| ERR_'||(i%1000)||' | /api/v1/payments/'||i||E' |\n'||repeat('Порядок запуска сервиса. ',10))) from generate_series(1,10000)i;
analyze catalogue;analyze pages;analyze members;`);
  const origin = "http://127.0.0.1:4177";
  const queries = [
    "ERR_502",
    "настройками",
    "/api/v1/payments/45",
    "Инструкция 122",
    "тег25",
  ];
  const times = [];
  const sessions = Array.from({ length: 20 }, () =>
    randomBytes(32).toString("hex"),
  );
  await test.query(
    "insert into sessions select token,i,now()+interval '10 minutes' from unnest($1::text[]) with ordinality a(token,i)",
    [sessions],
  );
  await Promise.all(
    sessions.map(async (token, i) => {
      for (let j = 0; j < 10; j++) {
        const q = queries[(i + j) % queries.length],
          t = performance.now();
        const r = await fetch(origin + "/api/search", {
          method: "POST",
          headers: {
            origin,
            cookie: "doclio=" + token,
            "content-type": "application/json",
          },
          body: JSON.stringify({ q }),
        });
        const data = await r.json();
        assert.equal(r.status, 200);
        assert(data.total > 0, q);
        times.push(Math.round(performance.now() - t));
      }
    }),
  );
  times.sort((a, b) => a - b);
  console.log({
    requests: times.length,
    p50: times[99],
    p95: times[189],
    max: times.at(-1),
  });
} finally {
  server.kill();
  await test.end();
  await db.query("drop database " + name + " with (force)");
  await db.query("drop role if exists doclio_app_" + name);
  await db.end();
}
