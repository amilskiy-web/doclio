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
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "playwright";
const admin = client();
await admin("login", { login: "test", password: "integration-35742" });
const {
  spaces: [s, x],
} = await admin("init");
const space = s.id;
const other = await admin("save", {
  title: "Закрытая запись",
  md: "hiddenXYZ",
  space: x.id,
});
const doc = await admin("save", {
  title: "Документ API",
  space,
  md: "Таблица\n\n| Код |\n| --- |\n| A1 |",
});
const issue = (writable = true) =>
  admin("agentCreate", { space, label: "Бот", days: 7, writable });
const agent = await issue(),
  ro = await issue(false);
async function api(path, method = "GET", body, status = 200, key = agent) {
  const r = await fetch(origin + "/api/v1" + path, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + key.token,
    },
    body: JSON.stringify(body),
  });
  const v = await r.json();
  assert.equal(r.status, status, path + " " + JSON.stringify(v).slice(0, 130));
  return v;
}
assert.equal((await fetch(origin + "/api/v1/spaces")).status, 401);
assert.equal((await api("/spaces")).spaces.length, 1);
assert.equal((await api("/documents?q=hiddenXYZ")).total, 0);
await api("/documents/" + other.id, "GET", undefined, 404);
assert.equal((await api("/documents/" + doc.id)).rev, 1);
const spec = await (await fetch(origin + "/api/v1/openapi.json")).json();
assert(spec.paths["/drafts/{id}"].patch);
const data = {
  documentId: doc.id,
  baseRev: 1,
  title: "Документ API",
  requestId: crypto.randomUUID(),
  md: "| Код |\n| --- |\n| A2 |",
};
await api("/drafts", "POST", data, 403, ro);
const created = await api("/drafts", "POST", data);
assert.deepEqual(await api("/drafts", "POST", data), created);
await api("/drafts", "POST", { ...data, title: "Конфликт" }, 409);
const id = created.draftId,
  path = "/drafts/" + id;
await api(path, "GET", undefined, 404, await issue());
const mcp = new Client({ name: "doclio-test", version: "1" });
const transport = new StreamableHTTPClientTransport(new URL(origin + "/mcp"), {
  requestInit: { headers: { Authorization: "Bearer " + agent.token } },
});
try {
  await mcp.connect(transport);
  assert.equal((await mcp.listTools()).tools.length, 7);
  const scopes = [
    { space, writable: true },
    { space: x.id, writable: false },
  ];
  const change = (scopes, status = 200) =>
    admin("agentUpdate", { id: agent.id, scopes }, status);
  await change([], 400);
  await change([scopes[0], scopes[0]], 400);
  await change([{ space: 2147483647, writable: true }], 403);
  await change(scopes);
  const multi = await mcp.callTool({ name: "list_spaces", arguments: {} });
  assert.equal(multi.structuredContent.spaces.length, 2);
  const found = await mcp.callTool({
    name: "search_documents",
    arguments: { q: "hiddenXYZ" },
  });
  assert.equal(found.structuredContent.hits[0].id, other.id);
  assert.equal((await api("/documents?q=hiddenXYZ&space=" + space)).total, 0);
  assert.equal((await api("/documents/" + other.id)).space, x.id);
  await api("/documents?space=2147483647", "GET", undefined, 403);
  const fresh = {
    requestId: crypto.randomUUID(),
    title: "Проверка прав",
    md: "Тест",
  };
  await api("/drafts", "POST", fresh, 400);
  await api("/drafts", "POST", { ...fresh, space: x.id }, 403);
  await api(
    "/drafts",
    "POST",
    { ...fresh, documentId: other.id, baseRev: 1 },
    403,
  );
  await api(
    "/drafts",
    "POST",
    { ...fresh, space, documentId: other.id, baseRev: 1 },
    403,
  );
  await api(
    "/drafts",
    "POST",
    { ...fresh, space: x.id, documentId: doc.id, baseRev: 1 },
    409,
  );
  const newDraft = await api("/drafts", "POST", { ...fresh, space });
  assert.equal(newDraft.space, space);
  await change([
    { space, writable: false },
    { space: x.id, writable: true },
  ]);
  await api(path, "GET", undefined, 404);
  await api("/drafts", "POST", { ...fresh, space }, 403);
  await api("/drafts", "POST", { ...fresh, space: x.id }, 409);
  await change([{ space, writable: false }]);
  assert.equal((await mcp.listTools()).tools.length, 3);
  await api("/documents/" + other.id, "GET", undefined, 404);
  await change([scopes[0]]);
  const result = await mcp.callTool({
    name: "patch_draft",
    arguments: {
      id,
      draftRev: 1,
      requestId: crypto.randomUUID(),
      find: "| A2 |",
      replace: "| A3 |",
    },
  });
  assert.equal(result.structuredContent?.draftRev, 2, JSON.stringify(result));
  assert.equal((await api(path)).md, data.md.replace("A2", "A3"));
  assert.equal((await api("/documents/" + doc.id)).rev, 1);
  await api(
    path,
    "PUT",
    { draftRev: 1, title: "Тест", md: "Тест", requestId: crypto.randomUUID() },
    409,
  );
  const saved = await admin("resume", { key: id });
  const manual = await admin("draft", {
    ...saved,
    agentName: "Чужой",
    md: "Моя правка",
  });
  const handoff = await admin("resume", { key: id });
  assert.equal(handoff.agentName, "Бот");
  await admin("save", { ...handoff, ...manual, agentName: "Чужой" });
  assert.equal((await admin("page", { id: doc.id })).v.agentName, "Бот");
  await api(path, "GET", undefined, 404);
  await admin("agentRevoke", { id: agent.id });
  await api("/spaces", "GET", undefined, 401);
  await assert.rejects(mcp.listTools());
} finally {
  await mcp.close();
}
const help = await admin("knowledge", {
  help: true,
  q: "Как закрепить шапку таблицы?",
});
assert.equal(help.sources[0].id, "help-2");
assert(help.sources.every((x) => x.help));
assert.equal(
  (await admin("knowledge", { help: true, q: "hiddenXYZ" })).sources.length,
  0,
);
await admin("knowledge", { help: true, space, q: "агент" }, 400);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  await p.goto(origin);
  await p.fill("[name=login]", "test");
  await p.fill("[name=password]", "integration-35742");
  await p.click("form button");
  await p.click('button[aria-label="Спросить Doclio"]');
  await p.getByRole("button", { name: "Справка Doclio", exact: true }).click();
  await p.fill(".kb textarea", "Как закрепить шапку таблицы?");
  await p.click(".kb button[type=submit]");
  await p.locator(".kbSource").first().click();
  assert.equal(
    await p.locator(".kbSource").first().getAttribute("aria-expanded"),
    "true",
  );
  await p.reload();
  await p.locator('.rail [aria-label="Настройки"]').click();
  await p.getByText("API и MCP", { exact: false }).first().click();
  await p.fill("[name=label]", "Агент UI");
  await p.locator(".agentScopes select").nth(1).selectOption("read");
  await p.getByText("Создать токен", { exact: true }).click();
  assert(
    (await p.inputValue('[aria-label="Новый токен"]')).startsWith("doclio_"),
  );
  await p.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (v) => (window.promptCopy = v) },
    }),
  );
  await p.getByText("Скопировать промпт для агента", { exact: true }).click();
  const prompt = await p.evaluate(() => window.promptCopy);
  assert(
    prompt.includes(origin + "/mcp") &&
      prompt.includes("DOCLIO_TOKEN") &&
      !prompt.includes("doclio_"),
  );
  await p.getByText("Готово", { exact: true }).click();
  const tokenRow = p.locator(".agentToken").filter({ hasText: "Агент UI" });
  assert.equal(await tokenRow.locator("small").count(), 2);
  await tokenRow.getByText("Изменить права").click();
  await p.locator(".agentScopes select").nth(1).selectOption("none");
  await p.getByText("Сохранить права", { exact: true }).click();
  await tokenRow.waitFor();
  assert.equal(await tokenRow.locator("small").count(), 1);
} finally {
  await browser.close();
}
console.log(
  "PASS REST OpenAPI, MCP SDK, isolation, idempotency, draft handoff, revocation and UI",
);
