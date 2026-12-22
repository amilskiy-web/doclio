/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const origin = "http://127.0.0.1:4177";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  p.setDefaultTimeout(20000);
  async function api(action, data = {}) {
    const response = await p.request.post(origin + "/api/" + action, {
      headers: { origin },
      data,
    });
    assert(response.ok(), action + " " + response.status());
    return response.json();
  }
  await api("login", { login: "test", password: "integration-35742" });
  const space = (await api("init")).spaces.find((s) => s.role === "owner").id;
  const title = "Схема данных → витрина (уровень таблиц)";
  async function show(md) {
    const { id } = await api("save", { space, title, md });
    await p.goto(origin + "/#" + id);
    await p.locator(".reading h2").filter({ hasText: "Раздел" }).waitFor();
    await p
      .locator(".reading")
      .getByText(md.split("\n").at(-1), { exact: true })
      .waitFor();
  }
  const md = "# " + title + "\n\n## Раздел\n\nТекст публикации";
  await show(md);
  assert.equal(await p.locator(".document h1").count(), 1);
  assert.equal(
    await p.locator(".toc button").filter({ hasText: title }).count(),
    0,
  );
  assert.equal(
    await p.locator(".toc button").filter({ hasText: "Раздел" }).count(),
    1,
  );
  const download = p.waitForEvent("download");
  await p.click('button[aria-label="Скачать MD"]');
  assert.equal(await readFile(await (await download).path(), "utf8"), md);
  await p
    .getByRole("button", { name: "Редактировать", exact: true })
    .first()
    .click();
  await p.locator(".writing h1").first().waitFor();
  await p.getByRole("button", { name: "Markdown", exact: true }).click();
  assert.equal(await p.inputValue(".rawMD"), md);
  for (const [prefix, count] of [
    ["# Другой текст", 1],
    ["# **" + title + "**", 0],
    ["Введение\n\n# " + title, 1],
    ["# [" + title + "](https://example.org)", 1],
    ["# " + title + "\n\n# " + title, 1],
  ]) {
    await show(prefix + "\n\n## Раздел\n\n" + crypto.randomUUID());
    assert.equal(await p.locator(".reading h1").count(), count, prefix);
  }
  console.log("PASS title, contents, download, editor and distinct headings");
} finally {
  await browser.close();
}
