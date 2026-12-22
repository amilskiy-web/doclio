/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({
  viewport: { width: 1400, height: 950 },
  acceptDownloads: true,
});
p.on("pageerror", (e) => console.log("ERROR", e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text());
});
p.setDefaultTimeout(15000);
await p.goto("http://127.0.0.1:4177");
const click = (t) => p.getByText(t, { exact: true }).first().click(),
  shot = () => p.screenshot({ path: "work/ui.png" });
try {
  await p.waitForSelector("[name=login]");
  if (await p.locator("input[name=name]").count())
    await p.fill("[name=name]", "Анна Смирнова");
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.locator(".tree .page").filter({ hasText: "Реестр сервисов" }).click();
  await p.waitForSelector("th");
  await p.waitForSelector(".reading td");
  await shot();
  const original = await p.locator(".reading tr").allTextContents();
  const readPage = async () =>
    (
      await p.request.post("http://127.0.0.1:4177/api/page", {
        headers: { origin: "http://127.0.0.1:4177" },
        data: { id: new URL(p.url()).hash.slice(1) },
      })
    ).json();
  const first = await readPage();
  assert(first.v?.md);
  console.log(
    "rows",
    await p.locator("tr:visible").count(),
    await p.locator(".count").allTextContents(),
  );
  await p.locator("th").nth(1).click();
  await p.locator("label").filter({ hasText: "PROD" }).click();
  await click("Готово");
  console.log("filtered", await p.locator("tr:visible").count());
  await click("Редактировать");
  console.log("edit", await p.locator("tr:visible").count());
  await p.locator("td").nth(2).click();
  await p.keyboard.press("End");
  await p.keyboard.type("-new");
  await click("+ Строка");
  await click("+ Столбец");
  await click("Опубликовать");
  await p
    .locator(".meta")
    .filter({ hasText: "Версия " + (first.rev + 1) })
    .waitFor();
  console.log(
    "published",
    await p.locator("tr").count(),
    await p.locator("th").count(),
    await p.locator(".meta").textContent(),
  );
  await click("История");
  console.log((await p.locator("pre").textContent()).slice(0, 160));
  p.on("dialog", (d) => d.accept());
  await p.locator(".dialog select").first().selectOption("0");
  await p.getByText("Восстановить v").click();
  await p.waitForSelector(".dialog", { state: "hidden" });
  await p
    .locator(".meta")
    .filter({ hasText: "Версия " + (first.rev + 2) })
    .waitFor();
  await p.waitForSelector(".reading td");
  assert.deepEqual(await p.locator(".reading tr").allTextContents(), original);
  assert.equal((await readPage()).v.md, first.v.md);
  console.log(
    "restored",
    await p.locator("tr").count(),
    await p.locator("th").count(),
  );
} catch (e) {
  console.log(e.message, (await p.locator("body").innerText()).slice(-400));
  await p.screenshot({ path: "work/error.png" });
  throw e;
} finally {
  await browser.close();
}
