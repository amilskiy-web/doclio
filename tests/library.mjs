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
  reader = client();
await admin("login", { login: "test", password: "integration-35742" });
const {
    user,
    spaces: [s],
  } = await admin("init"),
  space = s.id;
const title = "Регламент QA",
  folder = "Инструкции/Биллинг",
  md =
    "## Платежи\n\nНастройками ёлки C++ /api/v1/payments\n\n| Сервис | Код |\n| --- | --- |\n| billing-api | ERR_502 |\n";
const { id } = await admin("save", {
  title,
  space,
  folder,
  md,
  tags: "финансы, API, API",
});
const page = () => admin("page", { id }),
  search = (q, params = {}) => admin("search", { q, ...params });
assert.equal((await page()).v.md, md);
assert(!(await admin("init")).docs.some((d) => "md" in d.v));
for (const q of [
  "настройку",
  "елка",
  "C++",
  "/api/v1/payments",
  "billing-api",
  "ERR_502",
  '"Настройками ёлки"',
  "финансы",
]) {
  const rows = await search(q, {
    folder: "Инструкции",
    space,
    tag: "API",
    author: user.id,
    from: "2021-01-01",
    until: "2040-01-01",
  });
  assert.equal(rows.total, 1, q);
  assert.equal(rows.hits[0].id, id);
}
assert.equal(
  (await search("ERR_502")).hits.find((d) => d.id === id).section,
  "Платежи",
);
for (const q of ['"настройку"', "ERRX502", "ERR%502"])
  assert(!(await search(q)).hits.some((d) => d.id === id));
assert(
  (
    await admin("save", {
      title,
      space,
      id,
      rev: 1,
      folder,
      md,
      tags: ["финансы", "API"],
    })
  ).unchanged,
);
const login = "reader" + Date.now(),
  password = crypto.randomUUID();
await admin("user", { login, password, name: "Поиск" });
await reader("login", { login, password });
await reader("password", { current: password, password: crypto.randomUUID() });
const person = (await admin("users")).at(-1).id;
await admin("role", { person, space, role: "reader" });
assert.equal((await reader("search", { q: title })).total, 1);
await admin("role", { person, space, role: "" });
assert.equal((await reader("search", { q: title })).total, 0);
await reader("page", { id }, 403);
console.log(
  "PASS index, morphology, punctuation, tags, bounds, access, duplicate publication",
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const errors = [];
  async function start() {
    const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => {
      console.log("error", e.message);
      errors.push(e.message);
    });
    await p.goto(origin + "/#" + id);
    await p.fill("[name=login]", "test");
    await p.fill("[name=password]", "integration-35742");
    await p.click("form button");
    await p.waitForSelector(".reading td");
    return p;
  }
  const p = await start();
  const click = (p, t) => p.getByText(t, { exact: true }).first().click();
  await click(p, "Редактировать");
  await p.locator(".writing h2").first().click();
  await p.click('[title="Переместить блок вниз"]');
  assert.equal(
    await p
      .locator(".writing .tiptap > *")
      .first()
      .evaluate((n) => n.tagName),
    "P",
  );
  await p.click('[title="Переместить блок вверх"]');
  assert.equal(
    await p
      .locator(".writing .tiptap > *")
      .first()
      .evaluate((n) => n.tagName),
    "H2",
  );
  await click(p, "Markdown");
  await p.fill(".rawMD", md + "\nЛичныйЧерновик534");
  await p.fill('[placeholder="Через запятую"]', "API, оплата");
  await click(p, "Просмотр");
  await p.waitForSelector(".reading td");
  await p.getByText("Сохранено на сервере", { exact: true }).waitFor();
  assert.equal((await search("ЛичныйЧерновик534")).total, 0);
  const key = (await admin("drafts")).find((d) => d.title === title).key;
  await reader("resume", { key }, 403);
  const other = await start();
  await other.click(".rail [aria-label=Черновики]");
  await other.locator(".draftItem .hit").filter({ hasText: title }).click();
  await click(other, "Markdown");
  assert.match(await other.inputValue(".rawMD"), /ЛичныйЧерновик534/);
  await other.close();
  await admin("save", {
    id,
    space,
    title,
    folder,
    rev: 1,
    md: md.replace("ERR_502", "ERR_503"),
    tags: "API",
  });
  await click(p, "Опубликовать");
  await p.waitForSelector(".review textarea");
  await p
    .locator(".review textarea")
    .last()
    .fill(md.replace("ERR_502", "ERR_503") + "\nОбщий итог");
  await click(p, "Продолжить в редакторе");
  await click(p, "Опубликовать");
  await p.waitForSelector(".reading td");
  assert.equal((await page()).rev, 3);
  assert.match((await page()).v.md, /Общий итог/);
  assert(!(await admin("drafts")).some((d) => d.key === key));
  assert.equal((await search("ERR_502", { folder })).total, 0);
  await click(p, "История");
  await p.waitForSelector(".changes");
  assert.equal(
    await p
      .locator(".review select")
      .first()
      .locator("option")
      .first()
      .getAttribute("value"),
    "2",
  );
  await p.locator(".review select").first().selectOption("0");
  await click(p, "Просмотр v1");
  await p.waitForSelector(".oldPage td");
  p.on("dialog", (d) => d.accept());
  await click(p, "Восстановить v1");
  await p.waitForSelector(".review", { state: "hidden" });
  assert.equal((await page()).rev, 4);
  assert.equal((await page()).v.md, md);
  await p.keyboard.press("Control+k");
  await p.fill(".finder input", "ERR_502");
  await p.click('[title="Фильтры поиска"]');
  await p.selectOption('[aria-label="Все теги"]', "финансы");
  await p
    .locator(".finder mark")
    .filter({ hasText: "ERR_502" })
    .first()
    .waitFor();
  await p.keyboard.press("Escape");
  const large =
    "| Номер | Код |\n| --- | --- |\n" +
    Array.from({ length: 350 }, (_, i) => "| " + i + " | QA_" + i + " |").join(
      "\n",
    );
  await admin("save", {
    id,
    space,
    folder,
    rev: 4,
    title,
    md: large,
    tags: "API",
  });
  await p.waitForFunction(
    () => document.querySelectorAll(".reading td").length === 700,
  );
  await click(p, "История");
  await p.locator(".review select").first().selectOption("4");
  await click(p, "Просмотр v5");
  await p.waitForSelector(".oldPage td");
  assert.equal(await p.locator(".oldPage td").count(), 700);
  await p.keyboard.press("Escape");
  assert.equal((await search("QA_349", { folder })).total, 1);
  await admin("trash", { space, id, trash: true });
  assert.equal((await search("ERR_502", { folder })).total, 0);
  assert.equal((await search("QA_349", { folder })).total, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS private draft across contexts, stale conflict, merge, restore, search and trash",
  );
} finally {
  await browser.close();
}
