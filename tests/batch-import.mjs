/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import Excel from "exceljs";
const origin = "http://127.0.0.1:4177";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
p.setDefaultTimeout(15000);
const file = (name, text) => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(text),
});
const api = async (action, data = {}) => {
  const r = await p.request.post(origin + "/api/" + action, {
    headers: { origin },
    data,
  });
  assert(r.ok(), action + " " + r.status());
  return r.json();
};
try {
  await p.goto(origin);
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.waitForSelector(".home");
  const space = (await api("init")).spaces[0].id;
  await api("save", { title: "Руководство", md: "Оригинал", space });
  await p.reload();
  await p.waitForSelector(".home");
  const book = new Excel.Workbook(),
    sheet = book.addWorksheet("Учёт");
  sheet.addRows([
    ["Оборудование", "Штук"],
    ["Монитор", 4],
    [null, 2],
  ]);
  sheet.mergeCells("A2:A3");
  const chooser = p.waitForEvent("filechooser");
  await p
    .locator(".topbar")
    .getByRole("button", { name: "Загрузить файлы" })
    .click();
  const dialog = await chooser;
  assert(dialog.isMultiple());
  await dialog.setFiles([
    file("start.md", "# Руководство\nНовая запись"),
    file("broken.xlsx", "broken"),
    file("Повтор.md", "# Руководство\nДругая запись"),
    file("Отделы.csv", "Город;Отдел\nМосква;ИТ"),
    file("Склад.xlsx", await book.xlsx.writeBuffer()),
  ]);
  await p.locator(".dialog .hit").first().click();
  const panel = p.locator(".batchImport");
  await panel.locator(".batchFooter .primary").waitFor();
  assert.equal(await panel.locator(".batchRow").count(), 5);
  assert.equal(await panel.locator('[data-state="error"]').count(), 1);
  assert.equal(await panel.locator("input:checked").count(), 3);
  assert.equal(await panel.locator("details").count(), 1);
  assert.match(await panel.innerText(), /Руководство \(копия 2\)/);
  await p.locator(".dialog").screenshot({ path: "work/batch-import.png" });
  await panel.locator(".batchFooter .primary").click();
  await panel.locator(".batchFooter").getByText("Готово").waitFor();
  assert.equal(await panel.locator('[data-state="done"]').count(), 3);
  const docs = (await api("init")).docs.filter((d) => d.space === space);
  assert.equal(docs.find((d) => d.v.title === "Руководство").rev, 1);
  assert(docs.some((d) => d.v.title === "Руководство (копия)"));
  assert(docs.some((d) => d.v.title === "Руководство (копия 2)"));
  const csv = docs.find((d) => d.v.title === "Отделы");
  assert.match((await api("page", { id: csv.id })).v.md, /Москва/);
  assert((await api("drafts")).some((x) => x.title === "Склад"));
  await panel.getByText("Готово").click();
  const title = "Пакетная загрузка " + Date.now();
  await api("space", { title });
  const empty = (await api("init")).spaces.find((s) => s.title === title);
  await p.goto(origin + "/#space/" + empty.id);
  await p.reload();
  await p.waitForSelector(".inside");
  for (const area of [".inside .nothing", ".topbar"]) {
    const pick = p.waitForEvent("filechooser");
    await p
      .locator(area)
      .getByRole("button", { name: "Загрузить файлы" })
      .click();
    const files = await pick;
    assert(files.isMultiple());
    await files.setFiles([file("А.md", "# Первый"), file("Б.md", "# Второй")]);
    await panel.locator(".batchFooter .primary").waitFor();
    assert.equal(await panel.locator("input:checked").count(), 2);
    assert.match(await panel.innerText(), /Пакетная загрузка/);
    await panel.getByText("Готово").click();
  }
  assert.equal(
    (await api("drafts")).filter((d) => d.space === empty.id).length,
    4,
  );
  await p.click(".brandLink");
  await p.waitForSelector(".home");
  const folder = p.locator(".tree .branchFolder").first();
  const path = await folder.locator(".folderTitle").getAttribute("title");
  const dt = await p.evaluateHandle(() => {
    const d = new DataTransfer();
    for (const title of ["Обзор импорта", "Описание импорта"])
      d.items.add(new File(["# " + title + "\nТекст"], title + ".md"));
    return d;
  });
  await folder.dispatchEvent("drop", { dataTransfer: dt });
  await panel.locator(".batchFooter .primary").waitFor();
  const drafts = (await api("drafts")).filter((x) =>
    x.title.endsWith(" импорта"),
  );
  assert.equal(drafts.length, 2);
  for (const draft of drafts)
    assert.equal((await api("resume", { key: draft.key })).folder, path);
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p
      .locator(".dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await panel.getByTitle("Открыть черновик").first().click();
  await p.waitForSelector(".writing");
  console.log(
    "PASS multiple files, partial failure, copies, warnings, publication, folder drop and resume",
  );
} finally {
  await browser.close();
}
