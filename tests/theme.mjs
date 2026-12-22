/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1440, height: 920 } });
p.setDefaultTimeout(15000);
p.on("pageerror", (e) => console.log("ERROR", e.message));
const shot = async (n) => {
  await p.mouse.move(1100, 10);
  await p.waitForTimeout(280);
  await p.screenshot({ path: "work/" + n + ".png" });
};
try {
  await p.goto("http://127.0.0.1:4177");
  await p.waitForSelector("[name=login]");
  if (await p.locator("[name=name]").count())
    await p.fill("[name=name]", "Анна Смирнова");
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.click(".topbar .switchTheme");
  await p.locator(".spaceName").first().click();
  await p.waitForSelector(".inside");
  assert.equal(await p.locator(".shelves").count(), 0);
  await p.reload();
  await p.waitForSelector(".inside");
  assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  await shot("darkSpace");
  await p.fill(".spaceBar input", "billing-core");
  await p.waitForFunction(
    () => document.querySelectorAll(".record .entry").length === 2,
  );
  assert.equal(await p.locator(".record .entry").count(), 2);
  await p.fill(".spaceBar input", "");
  await p
    .locator(".folderCards button")
    .filter({ hasText: "Эксплуатация" })
    .click();
  await p.waitForSelector(".inside h1");
  assert.equal(await p.locator(".inside h1").innerText(), "Эксплуатация");
  await p.click(".topbar .primary");
  assert.equal(await p.locator("[list=folders]").inputValue(), "Эксплуатация");
  await p.getByText("Отменить", { exact: true }).click();
  await p
    .locator(".record .entry")
    .filter({ hasText: "Реестр сервисов" })
    .click();
  await p.waitForSelector(".sheet");
  await shot("darkDoc");
  await p.goBack();
  await p.waitForSelector(".inside");
  assert.equal(await p.locator(".inside h1").innerText(), "Эксплуатация");
  await p.locator(".tree .project").nth(1).click();
  await p.waitForSelector(".inside");
  assert.equal(await p.locator(".inside h1").innerText(), "Разработка");
  await p.locator(".tree .branch").first().click();
  assert.equal(await p.locator(".inside h1").innerText(), "Разработка");
  await p.click(".brandLink");
  await p.waitForSelector(".home");
  await shot("darkHome");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".spaceName").first().click();
  await p.waitForSelector(".inside");
  await shot("phoneSpace");
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.click(".switchTheme");
  await p.reload();
  await p.waitForSelector(".inside");
  assert.equal(await p.locator("html").getAttribute("data-theme"), "light");
  await p.setViewportSize({ width: 1440, height: 920 });
  await shot("lightSpace");
  console.log("THEME + SPACE OK");
} catch (e) {
  await shot("themeError");
  throw e;
} finally {
  await browser.close();
}
