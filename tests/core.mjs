/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4177";
function client() {
  let cookie = "";
  return async (a, b = {}, status = 200) => {
    if (a === "file") {
      const r = await fetch(origin + "/api/file/" + b.id, {
        headers: { cookie },
      });
      assert.equal(r.status, status);
      return r.text();
    }
    let r = await fetch(origin + "/api/" + a, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    if (r.headers.get("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const v = await r.json();
    assert.equal(r.status, status, JSON.stringify(v).slice(0, 100));
    return v;
  };
}
import { chromium } from "playwright";
const admin = client(),
  reader = client();
await admin("login", { login: "test", password: "integration-35742" });
const {
    user,
    spaces: [s],
  } = await admin("init"),
  space = s.id;

import Excel from "exceljs";
import JSZip from "jszip";
import { convert } from "../convert.mjs";
const title = "Стабилизация " + Date.now(),
  base = {
    title,
    space,
    folder: "",
    md: "Первый",
    draftId: crypto.randomUUID(),
  };
const a = await admin("draft", base);
assert.equal(a.draftRev, 1);
const next = { ...base, ...a, md: "Вторая правка" };
const b = await admin("draft", next);
await admin("draft", { ...next, md: "Устаревшая вкладка" }, 409);
await admin("discard", { key: base.draftId, ...a }, 409);
await admin("save", next, 409);
assert.equal((await admin("resume", { key: base.draftId })).md, next.md);
await admin("discard", { key: base.draftId, ...b });
await admin("draft", { ...next, ...b }, 409);
const login = "files" + Date.now(),
  password = crypto.randomUUID();
await admin("user", { login, password, name: "Файлы" });
await reader("login", { login, password });
await reader("password", { current: password, password: crypto.randomUUID() });
const person = (await admin("users")).find((p) => p.login === login).id;
const role = (role) => admin("role", { person, role, space });
await role("reader");
const file = await admin("upload", {
  space,
  data: Buffer.from("test").toString("base64"),
});
assert.equal(await admin("file", file), "test");
await reader("file", file, 403);
const md = "[Файл](/api/file/" + file.id + ")";
const { id } = await admin("save", { space, title, md });
assert.equal(await reader("file", file), "test");
const other = (await admin("init")).spaces.find((s) => s.id !== space);
await admin("move", { space: other.id, from: space, rev: 1, id }, 403);
await admin("relocate", { space, folder: "Папка", rev: 1, id });
assert.equal((await admin("page", { id })).folder, "Папка");
await admin("save", { space, id, title, rev: 1, md: "Без файла" });
await reader("file", file, 403);
await role("editor");
assert.equal(await reader("file", file), "test");
await admin("trash", { id, space, trash: true });
await admin("file", file, 403);
await admin("trash", { id, space, trash: false });
await role("");
await reader("file", file, 403);
await reader("history", { id, space }, 403);
await reader("page", { id }, 403);
await admin("save", { space, title, md: "| A |\n|---|\n|1<br>2|" }, 400);
console.log(
  "PASS draft CAS, stale discard and publish, move, attachments, history and trash",
);
const wb = new Excel.Workbook(),
  sheet = wb.addWorksheet("QA");
sheet.addRows([
  ["Дата", "Код", "Ссылка", "Доля", "Текст"],
  [
    new Date("2026-12-18T13:45:00Z"),
    42,
    { text: "Doclio", hyperlink: "https://example.org/docs" },
    0.25,
    "Первая\nВторая",
  ],
]);
sheet.getCell("A2").numFmt = "dd.mm.yyyy hh:mm";
sheet.getCell("B2").numFmt = "000000";
sheet.getCell("D2").numFmt = "0%";
const buffer = Buffer.from(await wb.xlsx.writeBuffer());
const converted = await admin("convert", {
  space,
  ext: "xlsx",
  data: buffer.toString("base64"),
});
assert(
  converted.md.includes(
    "2026-12-18 13:45:00 | 000042 | [Doclio](https://example.org/docs) | 25% | Первая Вторая",
  ),
  converted.md,
);
assert.match(converted.warnings[0], /QA!E2/);
sheet.getCell("B3").value = { formula: "2+2" };
await assert.rejects(
  convert("xlsx", Buffer.from(await wb.xlsx.writeBuffer())),
  /B3/,
);
const zip = new JSZip();
zip.file("data", Buffer.alloc(33 * 1024 * 1024));
await admin(
  "convert",
  {
    space,
    ext: "xlsx",
    data: await zip.generateAsync({ type: "base64", compression: "DEFLATE" }),
  },
  400,
);
assert((await admin("page", { id })).rev === 2);
console.log(
  "PASS Excel values, missing result, archive limit and continued service",
);

const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(origin + "/#" + id);
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.locator(".reading").waitFor();
  await p
    .locator("input[type=file]")
    .setInputFiles({
      name: "Контроль.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });
  await p.locator(".importWarnings").filter({ hasText: "QA!E2" }).waitFor();
  const td = p.locator(".writing td").first();
  await td.click();
  await p.keyboard.press("Enter");
  await p
    .locator(".cellWarning")
    .filter({ hasText: "Строка 2, столбец 1" })
    .waitFor();
  assert.equal(await td.locator("p").count(), 1);
  const click = (page, label) =>
    page.getByText(label, { exact: true }).first().click();
  await click(p, "Опубликовать");
  await p.locator(".reading td").first().waitFor();
  const download = p.waitForEvent("download");
  await p.locator('[title="Скачать всю таблицу в XLSX"]').first().click();
  const book = new Excel.Workbook();
  await book.xlsx.readFile(await (await download).path());
  const output = book.worksheets[0];
  assert.equal(output.getCell("A2").value, "2026-12-18 13:45:00");
  assert.equal(output.getCell("B2").value, "000042");
  assert.equal(output.getCell("C2").hyperlink, "https://example.org/docs");
  assert.equal(output.getCell("D2").value, "25%");
  console.log("PASS XLSX browser round trip, warned newline, blocked Enter");
  await click(p, "Редактировать");
  await click(p, "Markdown");
  await p.fill(".rawMD", "Начальная правка");
  await p
    .locator(".syncState")
    .filter({ hasText: "Сохранено на сервере" })
    .waitFor();
  const q = await ctx.newPage();
  await q.goto(p.url());
  await q.click(".rail [aria-label=Черновики]");
  await q
    .locator(".draftItem .hit")
    .filter({ hasText: "Контроль" })
    .first()
    .click();
  await click(q, "Markdown");
  assert.equal(await q.inputValue(".rawMD"), "Начальная правка");
  await p.fill(".rawMD", "Вкладка один");
  await p
    .locator(".syncState")
    .filter({ hasText: "Сохранено на сервере" })
    .waitFor();
  await q.fill(".rawMD", "Вкладка два");
  await q.locator(".changes").filter({ hasText: "Вкладка один" }).waitFor();
  await click(q, "Сохранить отдельный черновик");
  await q
    .locator(".syncState")
    .filter({ hasText: "Сохранено на сервере" })
    .waitFor();
  const copies = (await admin("drafts")).filter((d) => d.title === "Контроль");
  const bodies = await Promise.all(
    copies.map((d) => admin("resume", { key: d.key }).then((x) => x.md)),
  );
  assert.deepEqual(bodies.sort(), ["Вкладка два", "Вкладка один"]);
  console.log("PASS two tabs, comparison and separate draft");
  const code = String.fromCharCode(96) + "test-1" + String.fromCharCode(96);
  const range =
    "| Код | Ссылка | Команда | Статус |\n| :--- | ---: | :---: | --- |\n| A\\|B | [Сайт](https://example.org/docs) | " +
    code +
    " | PROD |\n| 000042 | B | C | QA |";
  const gfm = await admin("save", { space, title: "Контроль GFM", md: range });
  const g = await ctx.newPage();
  await g.goto(origin + "/#" + gfm.id);
  await g.waitForSelector(".reading td");
  const before = await g.locator(".reading td").allTextContents();
  await click(g, "Редактировать");
  await g.locator(".writing td").last().click();
  await g.keyboard.press("End");
  await g.keyboard.type("2");
  await click(g, "Опубликовать");
  await g.waitForSelector(".reading td");
  before[7] = "QA2";
  assert.deepEqual(await g.locator(".reading td").allTextContents(), before);
  const raw = (await admin("page", { id: gfm.id })).v.md;
  assert(
    raw.includes("A\\|B") &&
      raw.includes("[Сайт](https://example.org/docs)") &&
      raw.includes(code),
    raw,
  );
  assert.match(raw, /\|\s*:-+\s*\|\s*-+:\s*\|\s*:-+:\s*\|/);
  console.log(
    "PASS GFM isolated edit preserves link, inline code, alignment and escaped pipe",
  );
} finally {
  await browser.close();
}
