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

const init = await admin("init");
const space = init.spaces[0].id;
assert.equal(init.edition, "community");
assert(!Object.hasOwn(init, "adEnabled"));
assert(init.spaces.every((s) => !Object.hasOwn(s, "moderated")));
for (const action of [
  "reviewPolicy",
  "stats",
  "proposals",
  "proposal",
  "submit",
  "decide",
])
  await admin(action, { space }, 404);
await admin("settings", { space, title: "QA", icon: 1, moderated: true }, 400);
await admin("user", { domain: "ad", name: "Test", login: "directory" }, 400);
assert(!Object.hasOwn(await admin("badges"), "pending"));
const login = "local" + Date.now(),
  password = crypto.randomUUID();
await admin("user", { login, password, name: "Автор QA" });
const person = (await admin("users")).find((p) => p.login === login).id;
await admin("role", { space, person, role: "editor" });
await editor("login", { login, password });
await editor("password", { current: password, password: crypto.randomUUID() });
const target = (
  await admin("save", {
    space,
    title: "Цель QA",
    md: "Документ назначения",
    folder: "",
  })
).id;
const data = {
  space,
  title: "Граф QA",
  md:
    "[Цель QA](#" +
    target +
    ")\n\n~~~mermaid\nflowchart LR\nA[Первый] --> B[Второй]\n~~~".replaceAll(
      "~~~",
      "\x60\x60\x60",
    ),
  folder: "",
};

const { id } = await editor("save", data);
await admin("page", { id, view: true });
assert((await admin("related", { id: target })).some((row) => row.id === id));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log("ERROR", e.message);
    errors.push(e.message);
  });

  await p.goto(origin + "/#" + id);
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.waitForSelector(".document .diagram img");
  assert.equal(
    await p
      .locator(".rail [aria-label=Согласование], .rail [aria-label=Статистика]")
      .count(),
    0,
  );
  await p.locator(".reading a").filter({ hasText: "Цель QA" }).click();
  await p.waitForSelector(".related button");
  assert.equal(new URL(p.url()).hash, "#" + target);
  await p.getByText("Редактировать", { exact: true }).first().click();
  await p.click('[title="Ссылка на документ"]');
  await p.locator(".flow .hit").filter({ hasText: "Граф QA" }).first().click();
  await p.click('[title="Диаграмма Mermaid"]');
  await p.getByText("Markdown", { exact: true }).first().click();
  const raw = await p.inputValue(".rawMD");
  assert(raw.includes("#" + id), raw);
  assert(raw.includes("mermaid"));

  assert.deepEqual(errors, []);
  console.log(
    "PASS Community isolation, editor publication, links and Mermaid",
  );
} finally {
  await browser.close();
}
