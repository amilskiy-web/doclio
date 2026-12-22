/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4177";
function client() {
  let cookie = "";
  return async (a, b = {}, status = 200) => {
    let r = await fetch(origin + "/api/" + a, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    if (r.headers.get("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const v = await r.json();
    assert.equal(r.status, status, JSON.stringify(v).slice(0, 100));
    return v;
  };
}
import { chromium } from "playwright";
const admin = client(),
  editor = client();
await admin("login", { login: "test", password: "integration-35742" });
const space = (await admin("init")).spaces[0].id;
const login = "dev" + Date.now(),
  password = crypto.randomUUID();
await admin("user", { login, password, name: "Разработчик" });
const person = (await admin("users")).at(-1).id;
await editor("login", { login, password });
await editor("password", { current: password, password: crypto.randomUUID() });
const { id } = await admin("save", {
  space,
  title: "Обсуждения QA",
  md: "Текст для цитаты",
  folder: "",
});
const page = { id, rev: 1, space };
await editor("discussion", page, 403);
await admin("role", { person, space, role: "reader" });
await editor("comment", { ...page, body: "Недоступно" }, 403);
await editor("watch", { ...page, on: true });
await admin("role", { person, space, role: "editor" });
await editor("template", { space, title: "Тест", md: "текст", tags: "" }, 403);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } }),
    errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.setDefaultTimeout(15000);
  await p.goto(origin + "/#" + id);
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.waitForSelector(".reading p");
  await p.locator(".reading p").selectText();
  await p.click(".talk");
  await p.fill("#comment-text", "Проверить @" + login);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await click("Отправить");
  await p.waitForSelector(".threads .message");
  const {
    rows: [root],
  } = await editor("discussion", page);
  assert.equal(root.quote, "Текст для цитаты");
  assert.equal((await editor("badges")).unread, 1);
  assert.equal((await editor("alerts"))[0].kind, "Упоминание");
  await editor("seen", { all: true });
  await p.keyboard.press("Escape");
  await p.click(".brandLink");
  await editor("comment", { ...page, parent: root.id, body: "Уточнение" });
  await p.waitForSelector(".newsBell b");
  await p.click(".newsBell");
  await p.locator(".alertRow").first().click();
  await p.locator(".threads .replies").getByText("Уточнение").waitFor();
  await click("Закрыть обсуждение");
  await click("Закрытые · 1");
  await editor("comment", { ...page, parent: root.id, body: "Нет" }, 409);
  await p.keyboard.press("Escape");
  await p.click(".topbar .primary");
  await click("Шаблоны");
  await click("Описание сервиса");
  await p.waitForSelector(".writing td");
  await click("Шаблоны");
  await p.fill('[placeholder="Название шаблона"]', "Командный шаблон");
  await click("Сохранить из черновика");
  await p.getByText("Командный шаблон", { exact: true }).waitFor();
  assert.equal((await editor("templates", { space })).length, 1);
  await admin("save", { ...page, title: "Обсуждения QA", md: "Вторая версия" });
  assert.equal((await editor("alerts"))[0].kind, "Новая версия");
  await admin("role", { person, space, role: "" });
  assert.equal((await editor("alerts")).length, 0);
  assert.equal((await editor("badges")).unread, 0);
  assert.equal((await editor("templates", { space })).length, 0);
  await editor("discussion", page, 403);
  assert.deepEqual(errors, []);
  console.log(
    "PASS quote, mention, reply, inbox, close, templates, subscription, access revocation",
  );
} finally {
  await browser.close();
}
