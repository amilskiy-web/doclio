/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = process.env.DOCLIO_TEST_ORIGIN || "http://127.0.0.1:4177";
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  const api = async (a, b = {}) => {
    const r = await p.request.post(origin + "/api/" + a, {
      headers: { origin },
      data: b,
    });
    assert(r.ok(), a + " " + r.status());
    return r.json();
  };
  const creds = { login: "test", password: "integration-35742" };
  assert(!(await api("init")).setup, "Expected a seeded test database");
  await api("login", creds);
  const {
    spaces: [{ id: space }],
  } = await api("init");
  const { id } = await api("save", {
    space,
    title: "Проверка сети",
    md: "Исходник",
  });
  await p.goto(origin + "/#" + id);
  await p.locator(".reading").waitFor();
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await click("Редактировать");
  await click("Markdown");
  const held = Promise.withResolvers(),
    release = Promise.withResolvers();
  let calls = 0;
  await p.route("**/api/draft", async (route) => {
    calls++;
    if (calls === 1) {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
    } else if (calls === 2) await route.abort("failed");
    else await route.continue();
  });
  const local = () =>
    p.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("draft:"))
        .map((k) => JSON.parse(localStorage[k])),
    );
  await p.fill(".rawMD", "Первое изменение");
  await Promise.race([
    held.promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(Error("Ожидание запроса")), 15000).unref();
    }),
  ]);
  await p.fill(".rawMD", "Второе изменение");
  release.resolve();
  await p
    .locator(".syncState")
    .filter({ hasText: "Ошибка сохранения" })
    .waitFor();
  const [copy] = await local();
  assert.equal(copy.md, "Второе изменение");
  assert.equal(copy.draftRev, 1);
  assert.equal(
    (await api("resume", { key: copy.draftId })).md,
    "Первое изменение",
  );
  await p.click(".syncState");
  await p
    .locator(".syncState")
    .filter({ hasText: "Сохранено на сервере" })
    .waitFor();
  assert.equal(
    (await api("resume", { key: copy.draftId })).md,
    "Второе изменение",
  );
  assert.deepEqual(await local(), []);
  console.log("PASS delayed response, offline save, local recovery and retry");
} finally {
  await browser.close();
}
