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
  staff = client();
await admin("login", { login: "test", password: "integration-35742" });
const {
    user,
    spaces: [s],
  } = await admin("init"),
  space = s.id;
const login = "qa" + Date.now(),
  password = crypto.randomUUID(),
  fresh = crypto.randomUUID();
await admin("user", { name: "Проверка", login, password });
const person = (await admin("users")).at(-1).id;
await admin("role", { space, person: user.id, role: "editor" }, 409);
const { id: team } = await admin("team", { title: "QA", people: [person] });
const grant = (role) =>
  admin("settings", {
    space,
    title: s.title,
    icon: 1,
    groups: { [team]: role },
  });
await grant("editor");
await admin("role", { space, person, role: "reader" });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const manager = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  manager.setDefaultTimeout(15000);
  await manager.goto(origin);
  await manager.fill("[name=login]", "test");
  await manager.fill("[name=password]", "integration-35742");
  await manager.click("form button");
  await manager.click(".rail [aria-label=Настройки]");
  await manager.click(".preferences [aria-label=Участники]");
  const panel = manager.locator(".management");
  await panel.getByText("Группы", { exact: true }).click();
  await panel.getByText("Новая группа").click();
  await panel.getByPlaceholder("Название группы").fill("Пилот");
  await panel
    .locator("label")
    .filter({ hasText: login })
    .locator("input")
    .check();
  await panel.getByText("Сохранить группу").click();
  await panel.getByText("Пилот · 1").waitFor();
  await panel.getByText("Журнал", { exact: true }).click();
  await panel.locator(".logEntry").first().waitFor();
  await manager.close();
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto(origin);
  await p.fill("[name=login]", login);
  await p.fill("[name=password]", password);
  await p.click("form button");
  for (const [i, v] of [password, fresh, fresh].entries())
    await p.locator(".passForm input").nth(i).fill(v);
  await p.click(".passForm .primary");
  await p.locator(".spaceName").first().click();
  await p.click(".rail [aria-label=Настройки]");
  await p.waitForSelector(".preferences");
  assert.equal(
    await p
      .locator(
        '.preferences [aria-label="Doclio AI"],.preferences [aria-label=Участники]',
      )
      .count(),
    0,
  );
  await p.keyboard.press("Escape");
  await p.click(".folderActions button");
  await p.fill(".passForm input", "Раздел");
  await p.click(".passForm .primary");
  await p.waitForSelector(".folderTitle[title=Раздел]");
  await staff("login", { login, password: fresh });
  assert.equal((await staff("init")).spaces[0].role, "editor");
  await staff("users", {}, 403);
  await staff("folder", { space, path: "Раздел/ИТ/Сервисы" });
  const { id } = await staff("save", {
    space,
    folder: "Раздел/ИТ/Сервисы",
    title: "Внутренний материал",
    md: "Только для QA",
  });
  await staff("folder", { space, old: "Раздел", path: "Раздел/ИТ/Цикл" }, 409);
  await staff("folder", { space, old: "Раздел", remove: true }, 409);
  await staff("folder", { space, old: "Раздел", path: "Архив/Проект" });
  assert.equal(
    (await staff("init")).docs.find((d) => d.id === id).folder,
    "Архив/Проект/ИТ/Сервисы",
  );
  await p
    .locator(".tree .page")
    .filter({ hasText: "Внутренний материал" })
    .click();
  await p.getByText("Только для QA", { exact: true }).waitFor();
  await grant("reader");
  await staff("folder", { space, path: "Нет" }, 403);
  await admin("role", { space, person, role: "" });
  assert.equal((await staff("init")).spaces[0].role, "reader");
  await admin("deleteTeam", { id: team });
  await p
    .getByText("Только для QA", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal((await staff("init")).docs.length, 0);
  await admin("reset", { person, password });
  await staff("scope", {}, 401);
  await p.waitForSelector("[name=login]");
  await staff("login", { login, password });
  assert((await staff("init")).user.must_change);
  await admin("block", { person, blocked: true });
  await staff("scope", {}, 401);
  await staff("login", { login, password }, 403);
  await admin("block", { person, blocked: false });
  const log = await admin("audit");
  assert(log.some((e) => e.action === "Перенос папки"));
  assert(!JSON.stringify(log).includes(password));
  console.log(
    "PASS nested folders, roles, groups, audit, live revocation, password and block",
  );
} finally {
  await browser.close();
}
