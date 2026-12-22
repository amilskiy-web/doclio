/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fixture, testAI } from "./ai-test.mjs";
import { editionTests } from "../edition/tests.mjs";
import { Pool } from "pg";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { once } from "node:events";
mkdirSync("work", { recursive: true });
const db = new Pool({
  host: "127.0.0.1",
  port: 5487,
  user: "postgres",
  password: process.env.DB_PASSWORD,
  database: "postgres",
});
const name = "checks_" + Date.now();
await db.query("create database " + name);
const server = spawn(process.execPath, ["tests/boot.mjs"], {
  env: {
    ...process.env,
    ...(await fixture()),
    TEST_DB: name,
    AD_URL: "",
    PUBLIC_ORIGIN: "",
    CONTAINER: "",
  },
});
server.stderr.pipe(process.stderr);
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Test server unavailable");
    }),
  ]);
  for (const test of [
    "theme", "english",
    "ai",
    "aggregate",
    "test",
    "access",
    "workspace",
    "tables",
    "more",
    "design",
    "merged",
    "permissions",
    "library",
    "social",
    ...editionTests,
    "core",
    "recovery",
    "batch-import",
    "heading","agents",
  ]) {
    if (test === "ai") {
      await testAI();
      continue;
    }
    console.log("RUN", test);
    execFileSync(
      process.execPath,
      ["--import", "./tests/browser-check.mjs", "tests/" + test + ".mjs"],
      {
        stdio: "inherit",
      },
    );
  }
  console.log("PASS complete Doclio suite");
} finally {
  server.kill();
  await db.query("drop database " + name + " with (force)");
  await db.query("drop role if exists doclio_app_" + name);
  await db.end();
}
