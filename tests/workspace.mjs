/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import Excel from "exceljs";
import JSZip from "jszip";
import assert from "node:assert/strict";
import { convert } from "../convert.mjs";
const book = new Excel.Workbook();
for (let title of ["Серверы", "Сети"])
  book.addWorksheet(title).addRows([
    ["Название", "Версия"],
    ["Узел 1", "1.1"],
  ]);
const bytes = Buffer.from(await book.xlsx.writeBuffer());
const zip = new JSZip();
zip.file(
  "word/document.xml",
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Тест Word</w:t></w:r></w:p></w:body></w:document>',
);
assert.match(
  await convert("docx", await zip.generateAsync({ type: "nodebuffer" })),
  /Тест Word/,
);
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1440, height: 920 } });
p.setDefaultTimeout(20000);
p.on("pageerror", (e) => console.log("error", e.message));
const click = (t) => p.getByText(t, { exact: true }).first().click();
try {
  await p.goto("http://127.0.0.1:4177");
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.waitForSelector(".home");
  await p.locator(".tree .page").filter({ hasText: "Реестр сервисов" }).click();
  await p.waitForSelector(".toc button");
  await p.locator(".toc button").last().click();
  await p.click('[title="В избранное"]');
  await p.click(".rail [aria-label=Главная]");
  await p.waitForSelector(".entry");
  await p.screenshot({ path: "work/home.png" });
  await p.locator(".tile").first().locator("button[title^=Настройки]").click();
  await p.locator(".symbols button").nth(4).click();
  await p.locator(".person select").first().selectOption("reader");
  await click("Сохранить изменения");
  await p.waitForSelector(".prefs", { state: "hidden" });
  await p.locator(".tile").first().locator("button[title^=Настройки]").click();
  assert.equal(
    await p.locator(".person select").first().inputValue(),
    "reader",
  );
  await p.keyboard.press("Escape");
  const dt = await p.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["Имя;Код\nТест;222"], "Реестр.csv"));
    return d;
  });
  await p.locator(".tile").nth(1).dispatchEvent("drop", { dataTransfer: dt });
  await p.waitForSelector(".writing td");
  assert.match(await p.locator(".editingPath").innerText(), /Разработка/);
  await click("Опубликовать");
  await p.waitForSelector(".reading td");
  await p.mouse.move(10, 10);
  await p
    .locator(".tree button.page")
    .filter({ hasText: /^Реестр$/ })
    .dragTo(p.locator(".project").last());
  await p.getByText("Перенос между пространствами отключён").waitFor();
  assert.match(await p.locator(".crumb").innerText(), /Разработка/);
  await p.locator("input[type=file]").setInputFiles({
    name: "Листы.xlsx",
    mimeType: "application/octet-stream",
    buffer: bytes,
  });
  await p.waitForSelector(".writing td");
  assert.equal(await p.locator(".writing table").count(), 2);
  await click("Опубликовать");
  await p.waitForSelector(".toc button");
  assert.equal(await p.locator(".reading table").count(), 2);
  console.log(
    "home + settings + access + CSV drop + blocked move + XLSX + DOCX + TOC OK",
  );
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-500));
  throw e;
} finally {
  await browser.close();
}
