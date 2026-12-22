/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const origin = "http://127.0.0.1:4177";
  const page = await browser.newPage({ locale: "fr-FR" });
  page.setDefaultTimeout(10000);
  await page.goto(origin);
  await page.getByText("Sign in to Doclio").waitFor();
  await page.fill("[name=login]", "test");
  await page.fill("[name=password]", "integration-35742");
  await page.click("form button");
  await page.getByText("Инфраструктура", {exact:true}).first().waitFor();
  await page.click('[aria-label="Settings"]');
  const picker = page.locator(".preferences select").first();
  assert.equal(await picker.inputValue(), "en");
  const response = await page.request.post(origin + "/api/knowledge", {
    headers: {origin}, data: {q:"export Excel",help:true,language:"en"}
  });
  assert(response.ok());
  assert.match(await response.text(), /Sort, filter and export/);
  await picker.selectOption("ru");
  await page.waitForSelector('html[lang="ru"] [aria-label="Настройки"]');
  await page.reload();
  await page.click('[aria-label="Настройки"]');
  assert.equal(await picker.inputValue(), "ru");
  await picker.selectOption("en");
  await page.waitForSelector('html[lang="en"] [aria-label="Settings"]');
} finally {
  await browser.close();
}
