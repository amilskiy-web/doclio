/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import child from "node:child_process";
import { importDocument } from "../import-worker.mjs";
import JSZip from "jszip";

test("Слишком большой файл отклоняется до запуска конвертера", async () => {
  await assert.rejects(
    importDocument("csv", Buffer.alloc(8000001).toString("base64")),
    /8 МБ/,
  );
});
test("Перед чтением DOCX проверяется число элементов", async () => {
  const zip = new JSZip();
  for (let i = 0; i <= 2000; i++) zip.file("part" + i, "");
  await assert.rejects(
    importDocument("docx", await zip.generateAsync({ type: "base64" })),
    /2000/,
  );
});
test("Параллельные импорты не занимают больше двух мест", async () => {
  const csv = Buffer.from("Код;Среда\n000042;PROD").toString("base64");
  const a = importDocument("csv", csv),
    b = importDocument("csv", csv);
  await assert.rejects(importDocument("csv", csv), /Повторите позже/);
  for (const r of await Promise.all([a, b])) assert.match(r.md, /000042/);
});
test("Тайм-аут и выход процесса освобождают место для следующих файлов", async (t) => {
  // Simulate stalled and terminated workers without stressing the host.
  const workers = [];
  t.mock.method(child, "fork", (_path, _args, opts) => {
    assert.deepEqual(opts.execArgv, ["--max-old-space-size=256"]);
    assert(!("DB_PASSWORD" in opts.env));
    const worker = new EventEmitter();
    worker.send = () => {};
    worker.kill = () => {
      worker.killed = true;
      worker.emit("exit", 1);
    };
    workers.push(worker);
    return worker;
  });
  syncBuiltinESMExports();
  try {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const slow = importDocument("csv", "YQ==");
    const failed = importDocument("csv", "Yg==");
    const timed = assert.rejects(slow, /время импорта/);
    const stopped = assert.rejects(failed, /памяти/);
    workers[1].emit("exit", 1);
    t.mock.timers.tick(20000);
    await Promise.all([timed, stopped]);
    assert(workers[0].killed);
    const ok = importDocument("csv", "Yw==");
    workers[2].emit("message", { md: "ok" });
    assert.equal((await ok).md, "ok");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});
