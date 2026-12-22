/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.on("pageerror", (e) => console.error(e.message));
  p.setDefaultTimeout(15000);
  await p.goto("http://127.0.0.1:4177");
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.locator(".tree .page").filter({ hasText: "Реестр сервисов" }).click();
  await p.waitForSelector("th");
  for (let [i, txt] of [
    [1, "PROD"],
    [4, "Работает"],
  ]) {
    await p.locator("th").nth(i).click();
    await p.locator("label").filter({ hasText: txt }).click();
    await click("Готово");
  }
  assert.equal(await p.locator("tr:visible").count(), 4);
  await p.getByText("Сбросить фильтры").click();
  assert.equal(await p.locator("tr:visible").count(), 11);
  console.log("AND + reset OK");
  const md =
    "# Импорт " +
    Date.now() +
    "\n\n|Имя|Значение|\n|---|---|\n|А|ERR_777|\n|Б|999|";
  await p.locator("input[type=file]").setInputFiles({
    name: "a.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(md),
  });
  await p.waitForSelector(".writing td");
  await click("Опубликовать");
  await p.locator(".reading td").filter({ hasText: "ERR_777" }).waitFor();
  assert.equal(await p.locator("tr").count(), 3);
  await p.keyboard.press("Control+k");
  await p.fill(".dialog input", "ERR_777");
  await p.locator(".hit").first().click();
  console.log("MD import/search OK");
  await click("Создать");
  await p.fill("input.title", "Вставка Excel");
  await p.click('[title="Таблица из Excel"]');
  await p.fill("textarea", "Сервис\tАдрес\nОплата\tapp.test\nФайлы\tfile.test");
  await click("Вставить");
  await click("Опубликовать");
  await p.locator(".reading td").filter({ hasText: "file.test" }).waitFor();
  assert.equal(await p.locator("tr").count(), 3);
  const download = p.waitForEvent("download");
  await p.click('[title="Скачать MD"]');
  let body = await (await download).createReadStream();
  let text = "";
  for await (const chunk of body) text += chunk;
  console.log(text);
  assert(text.includes("file.test"));
  await p.click(".rail [aria-label=Настройки]");
  await p.click(".preferences [aria-label=Участники]");
  await p.waitForSelector(".member");
  console.log("users OK");
} finally {
  await browser.close();
}
