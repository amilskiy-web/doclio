/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
p.setDefaultTimeout(15000);
p.on("pageerror", (e) => console.error(e.message));
const shot = async (name) => {
  await p.waitForTimeout(240);
  await p.screenshot({ path: "work/" + name + ".png" });
};
try {
  await p.goto("http://127.0.0.1:4177");
  await p.waitForSelector("[name=login]");
  if (await p.locator("[name=name]").count())
    await p.fill("[name=name]", "Анна Смирнова");
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.waitForSelector(".home");
  assert.equal(await p.locator(".folderArt").count(), 0);
  await p.click(".bookmark");
  await shot("desk");
  await p.getByText("Новое пространство", { exact: true }).click();
  await p.fill(".newSpace input", "Проекты");
  await p.click(".newSpace button");
  await p.waitForSelector(".shelves .tile:nth-child(4)");
  await p.waitForSelector(".toast", { state: "hidden", timeout: 7500 });
  await shot("four");
  await p.click(".railFold");
  assert.equal(await p.locator("aside").count(), 0);
  await p.reload();
  await p.waitForSelector(".rail");
  assert.equal(await p.locator("aside").count(), 0);
  await p.click(".railFold");
  await p.waitForSelector(".tree");
  await p.click(".rail [aria-label=Избранное]");
  assert.equal(await p.locator(".record .entry").count(), 1);
  assert.equal(await p.locator(".collection h1").innerText(), "Избранное");
  assert.equal(await p.locator(".shelves,.library .tabs").count(), 0);
  await shot("favorites");
  await p.click(".record .entry");
  await p.waitForSelector(".reading");
  await p.click(".rail [aria-label=Недавние]");
  await p.waitForSelector(".collection .entry");
  assert.equal(await p.locator(".collection h1").innerText(), "Недавние");
  assert.equal(await p.locator(".shelves").count(), 0);
  await p.click(".rail [aria-label=Пространства]");
  await p.reload();
  await p.waitForSelector(".collection .tile");
  assert.equal(await p.locator(".library").count(), 0);
  await shot("spaces-list");
  await p.fill(".collectionSearch input", "Проекты");
  assert.equal(await p.locator(".tile").count(), 1);
  await p.click(".spaceName");
  await p.waitForSelector(".inside");
  await p.goBack();
  await p.waitForSelector(".collection .tile");
  for (const name of ["Корзина", "Настройки"]) {
    await p.click(".rail [aria-label=" + name + "]");
    await p.waitForSelector(".dialog");
    await p.keyboard.press("Escape");
  }
  await p.click(".accountChip");
  await p.waitForSelector(".preferences");
  assert.equal(
    await p.locator(".prefIdentity small").innerText(),
    "Администратор",
  );
  await shot("settingsHub");
  await p.fill(".prefSearch input", "группы");
  await p.click(".preferences [aria-label=Участники]");
  await p.waitForSelector(".management");
  await p.click('[aria-label="К настройкам"]');
  await p.click(".prefChoices button:last-child");
  await shot("settingsDark");
  await p.click(".prefChoices button:first-child");
  await p.click(".preferences .prefGroup button[aria-label^=Настройки]");
  await p.waitForSelector('.dialog[aria-label="Настройки пространства"]');
  await p.keyboard.press("Escape");
  await p.click(".rail [aria-label=Главная]");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("phone");
  await p.click(".accountChip");
  await p.waitForSelector(".preferences");
  await shot("settingsPhone");
  assert(
    await p
      .locator(".dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.keyboard.press("Escape");
  await p.click(".mobileMenu");
  await p.waitForSelector(".tree");
  await p.click(".rail [aria-label=Главная]");
  await p.waitForSelector(".tree", { state: "hidden" });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.setViewportSize({ width: 1440, height: 960 });
  await p.click(".globalSearch");
  await p.fill(".finder input", "auth-gateway");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".sheet");
  await shot("read");
  await p.click('[title="Развернуть таблицу"]');
  await p.waitForSelector(".theatre");
  await shot("focus");
  await p.keyboard.press("Escape");
  await p.waitForSelector(".theatre", { state: "hidden" });
  await p.click('[title="На всю ширину"]');
  await p.waitForSelector(".expanded");
  await p.keyboard.press("Escape");
  await p.waitForSelector(".expanded", { state: "hidden" });
  await p.click(".actions .outline");
  await p.waitForSelector(".writing td");
  await p.locator(".writing td").first().click();
  await shot("editorView");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("editorSmall");
  console.log("DESIGN OK");
} catch (e) {
  await shot("designerr");
  console.log((await p.locator("body").innerText()).slice(-300));
  throw e;
} finally {
  await browser.close();
}
