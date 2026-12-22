/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { config, runtimeDatabase } from "../database.mjs";
import { edition } from "../edition/server.mjs";
process.env.TEST_DB = "checks_" + Date.now();
process.env.CONTAINER = "";
process.env.DB_APP_PASSWORD = crypto.randomUUID();
const { user: role, database, ...params } = config();
const admin = new Client({
  ...params,
  user: "postgres",
  password: process.env.DB_PASSWORD,
  database: "postgres",
});
const db = new Client({
  ...params,
  user: "postgres",
  password: process.env.DB_PASSWORD,
  database,
});
const env = { ...process.env };
const migrate = () =>
  execFileSync(process.execPath, ["migrate.mjs"], {
    env,
    stdio: "pipe",
    encoding: "utf8",
  });
await admin.connect();
await admin.query("create database " + database);
try {
  await db.connect();
  await db.query(
    "create table ai_settings(singleton boolean);create view passages as select 1 as n",
  );
  assert.throws(migrate);
  assert.equal(
    (await db.query("select to_regclass('people') t")).rows[0].t,
    null,
  );
  await db.query("drop view passages;drop table ai_settings");
  assert.match(migrate(), /applied 5/);
  assert.match(migrate(), /applied 0/);
  const app = await runtimeDatabase(edition.name);
  try {
    await app.query("select count(*) from pages");
    for (const stmt of [
      "create table forbidden(id int)",
      "alter table people add column x int",
      "truncate pages",
      "delete from doclio_schema",
      "update events set action='test'",
    ])
      await assert.rejects(app.query(stmt), { code: "42501" });
  } finally {
    await app.end();
  }
  await db.query(
    "update doclio_schema set checksum='mismatch' where version=1",
  );
  assert.throws(migrate, /Расхождение миграции/);
  await db.query(
    "insert into doclio_schema(version,title,checksum) values(6,'future','future')",
  );
  await assert.rejects(runtimeDatabase(edition.name), /Проверьте редакцию/);
  console.log(
    "PASS transactional rollback, replay, restricted runtime, checksum and future schema",
  );
} finally {
  await db.end();
  await admin.query("drop database " + database + " with (force)");
  await admin.query("drop role if exists " + role);
  await admin.end();
}
