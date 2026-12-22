/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import Excel from "exceljs";
import assert from "node:assert/strict";
import { convert } from "../convert.mjs";
import { chromium } from "playwright";
const book = new Excel.Workbook();
const s = book.addWorksheet("Отчёт");
s.addRows([
  ["Общий реестр"],
  ["Проект", "Сервисы"],
  [null, "Система", "Цена"],
  ["Пилот", "API", 15],
  [null, "Касса", 20],
  ["Итого", null, { formula: "SUM(C4:C5)", result: 35 }],
]);
for (const range of ["A1:C1", "A2:A3", "B2:C2", "A4:A5", "A6:B6"])
  s.mergeCells(range);
const buffer = Buffer.from(await book.xlsx.writeBuffer());
const info = {};
const md = await convert("xlsx", buffer, info);
console.log(md);
assert(info.hasMerges);
assert(md.includes("| Проект | Сервисы / Система | Сервисы / Цена |"));
assert(md.includes("| Пилот | Касса | 20 |"));
assert(md.includes("| Итого |  | 35 |"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  await p.goto("http://127.0.0.1:4177");
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.locator(".tree .page").first().click();
  await p.locator(".reading").first().waitFor();
  await p.locator("input[type=file]").setInputFiles({
    name: "Группы.xlsx",
    mimeType: "application/octet-stream",
    buffer,
  });
  await p
    .getByText("Объединённые ячейки преобразованы", { exact: false })
    .waitFor();
  await p.getByText("Опубликовать", { exact: true }).click();
  await p.locator(".reading th").first().click();
  await p.locator("label").filter({ hasText: "Пилот" }).click();
  await p.getByText("Готово", { exact: true }).click();
  assert.equal(await p.locator("tbody tr:visible").count(), 2);
  console.log("Merged import + publish + filter OK");
} finally {
  await browser.close();
}
