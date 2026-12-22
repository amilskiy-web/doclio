/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { maintenance, nextRun, folderPath } from "../maintenance.mjs";
import { config, runtimeDatabase } from "../database.mjs";
import { edition } from "../edition/server.mjs";
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import path from "node:path";
import os from "node:os";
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
await admin.connect();
await admin.query("create database " + database);
let db;
const folder = await fs.mkdtemp(path.join(os.tmpdir(), "Doclio проверка "));
try {
  execFileSync(process.execPath, ["migrate.mjs"]);
  db = await runtimeDatabase(edition.name);
  const query = async (q, ...a) => (await db.query(q, a)).rows;
  const handle = maintenance(db, query);
  const status = () => handle("backupStatus", {});
  const wait = async () => {
    for (let i = 0; i < 180; i++) {
      const j = (await status()).jobs[0];
      if (j?.finished) return j;
      await pause(500);
    }
    throw Error("timeout");
  };
  await pause(200);
  if (process.platform === "win32") {
    const unc = String.raw`\\NAS\Share\Doclio`;
    assert.equal(folderPath(unc), unc);
    assert.throws(() => folderPath(String.raw`\\?\C:\Temp`));
  }
  const settings = {
    folder,
    frequency: "weekly",
    day: 1,
    time: "12:30",
    days: 7,
    revision: 0,
  };
  assert.equal(nextRun(settings, new Date(2026, 11, 21, 13)).getDate(), 28);
  await assert.rejects(
    handle("backupCheck", { ...settings, folder: "../bad" }),
  );
  await handle("backupCheck", settings);
  await handle("backupSave", settings, null);
  await assert.rejects(handle("backupSave", settings, null));
  await handle("backupRun", { revision: 1 }, null);
  await assert.rejects(handle("backupRun", { revision: 1 }, null));
  const first = await wait();
  assert.equal(first.problem, null);
  assert(first.bytes > 0 && first.digest);
  console.log(
    "PASS path with spaces, schedule, concurrency, pg_dump, checksum, readback",
  );
  await handle("backupVerify", { id: first.id }, null);
  assert.equal((await wait()).problem, null);
  await query("update maintenance_policy set due=now()-interval '1 minute'");
  await query(
    "insert into maintenance_jobs(id,kind,folder,filename,digest,finished) values($1,'schedule',$2,$3,$4,now()-interval '8 days')",
    crypto.randomUUID(),
    folder,
    first.filename.replace(/.{36}\.dump$/, crypto.randomUUID() + ".dump"),
    first.digest,
  );
  const [expired] = await query(
    "select filename from maintenance_jobs where kind='schedule'",
  );
  for (const ext of ["", ".sha256"])
    await fs.copyFile(
      path.join(folder, first.filename) + ext,
      path.join(folder, expired.filename) + ext,
    );
  await fs.writeFile(path.join(folder, "unrelated.dump"), "keep");
  maintenance(db, query);
  for (let i = 0; i < 160; i++) {
    if (
      (await status()).jobs[0]?.kind === "schedule" &&
      (await status()).jobs[0]?.finished
    )
      break;
    await pause(500);
  }
  assert.equal((await status()).jobs[0].kind, "schedule");
  assert.equal((await status()).jobs[0].problem, null);
  await assert.rejects(fs.access(path.join(folder, expired.filename)));
  await fs.access(path.join(folder, "unrelated.dump"));
  await fs.access(path.join(folder, first.filename));
  console.log(
    "PASS catch-up, retention, manual and unrelated archives preserved",
  );
  await fs.appendFile(path.join(folder, first.filename), "damage");
  await handle("backupVerify", { id: first.id }, null);
  assert.match((await wait()).problem, /сумма/);
  console.log("PASS recheck and corrupted archive detection");
} finally {
  if (db) await db.end();
  await admin.query("drop database " + database + " with (force)");
  await admin.query("drop role if exists " + role);
  await admin.end();
  if (
    path.dirname(folder) === os.tmpdir() &&
    path.basename(folder).startsWith("Doclio проверка ")
  )
    await fs.rm(folder, { recursive: true });
}
