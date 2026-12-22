/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright";
let notifyStart, releaseAnswer;
export async function fixture() {
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer fixture-key") {
      res.writeHead(401);
      res.end();
      return;
    }
    if (req.url === "/v1/models")
      return res.end(
        JSON.stringify({ data: [{ id: "mock-chat" }, { id: "mock-vector" }] }),
      );
    let data = "";
    for await (const chunk of req) data += chunk;
    const b = JSON.parse(data);
    if (req.url === "/v1/embeddings" && b.model === "mock-vector")
      return res.end(
        JSON.stringify({
          data: b.input.map((text, index) => ({
            index,
            embedding: /Nebula|звездопыль/i.test(text)
              ? [1, 0, 0]
              : text === "УникальныйЯкорь"
                ? [0, 0, 1]
                : [0, 1, 0],
          })),
        }),
      );
    if (b.messages?.length === 2) {
      const { source, instruction } = JSON.parse(b.messages[1].content);
      if (typeof source === "string") {
        const isSummary = b.model === "mock-summary";
        assert(isSummary || b.model === "mock-edit");
        const content = isSummary
          ? source.includes("Nebula")
            ? "**Резюме Nebula**"
            : "Кратко"
          : instruction
            ? "## Инструкция"
            : "Исправлено";
        return res.end(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content } }],
          }),
        );
      }
      const { question, sources, columns } = JSON.parse(b.messages[1].content);
      if (columns)
        return res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    op: "count",
                    column: null,
                    group: null,
                    filters: [{ column: 0, op: "=", value: "Nebula" }],
                  }),
                },
              },
            ],
          }),
        );
      if (b.stream && !columns) {
        const { history } = JSON.parse(b.messages[1].content);
        if (question === "И кто это?")
          assert.equal(history.at(-1).answer.startsWith("**Лидия**"), true);
        res.setHeader("Content-Type", "text/event-stream");
        const frame = (content) =>
          "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\n";
        const bytes = Buffer.from(frame("**Лидия**"));
        res.write(bytes.subarray(0, bytes.indexOf("Л") + 1));
        res.write(bytes.subarray(bytes.indexOf("Л") + 1));
        await new Promise((r) => setTimeout(r, 550));
        return res.end(
          frame(
            " [1]\n\n## Контакты\n\n- Куратор\n\n| Имя | Код |\n|---|---|\n| Лидия | `[1]` |\n\n<script>bad()</script>",
          ) + "data: [DONE]\n\n",
        );
      }
      if (question.includes("ожидание")) {
        await new Promise((r) => {
          releaseAnswer = r;
          notifyStart();
        });
      }
      return res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: sources[0]?.body.includes("Куратор — Лидия")
                  ? "Лидия [1]"
                  : sources[0]?.title?.includes("закрепить шапку") ? "Шапка [1]" : "NO_DATA",
              },
            },
          ],
        }),
      );
    }
    if (req.url === "/v1/chat/completions" && b.model === "mock-chat")
      return res.end(
        b.stream
          ? 'data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n'
          : JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
      );
    res.writeHead(404);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  const url = "http://127.0.0.1:" + server.address().port + "/v1";
  return {
    AI_LOCAL_URLS: url,
    AI_CLOUD_URLS: "https://example.invalid/v1",
    AI_KEYS: JSON.stringify({ [url]: "fixture-key" }),
  };
}
export async function testAI() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({ locale:"ru-RU" });
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto("http://127.0.0.1:4177");
    await p.fill("[name=login]", "test");
    await p.fill("[name=password]", "integration-35742");
    await p.click("form button");
    await p.click(".rail [aria-label=Настройки]");
    await p.click('.preferences button[aria-label="Doclio AI"]');
    const panel = p.locator(".aiPanel");
    const click = (name) =>
      panel.getByRole("button", { name, exact: true }).first().click();
    const saved = async () => {
      await click("Сохранить");
      await panel.getByText("Сохранено", { exact: true }).waitFor();
    };
    await click("Только локально");
    await click("+ Добавить");
    await saved();
    await click("Получить модели");
    await panel
      .getByText(/mock-chat/)
      .first()
      .waitFor({ state: "attached" });
    for (const [i, m] of ["mock-chat", "mock-vector"].entries()) {
      const row = panel.locator(".aiTask").nth(i);
      await row.locator("select").selectOption({ index: 1 });
      await row.locator("input").fill(m);
    }
    await saved();
    await click("Проверить");
    await panel.getByText("Работает").waitFor();
    await click("Поток");
    await panel.getByText("Выполняется…").waitFor({ state: "hidden" });
    await panel.locator(".aiTask").nth(1).getByRole("button").click();
    await panel.getByText("3 измерений").waitFor();
    const post = (a, b) =>
      p.evaluate(
        async ([a, b]) => {
          const r = await fetch("/api/" + a, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(b),
          });
          return [r.status, await r.json()];
        },
        [a, b],
      );
    const [, s] = await post("aiSettings", {});
    assert(!JSON.stringify(s).includes("fixture-key"));
    assert.equal(
      (
        await post("aiProbe", {
          revision: s.revision,
          task: "chat",
          stream: true,
        })
      )[1].ok,
      true,
    );
    await checkLibrary(p, post, s);
    s.config.library = false;
    const c = s.config.connections[0];
    c.url = "https://example.invalid/v1";
    assert.equal((await post("aiSave", s))[0], 200);
    assert.equal(
      (await post("aiModels", { revision: s.revision + 1, id: c.id }))[0],
      403,
    );
    assert.equal((await post("aiSave", s))[0], 409);
    s.revision++;
    c.url = "http://127.0.0.1:1111";
    assert.equal((await post("aiSave", s))[0], 400);
    console.log("PASS Doclio AI");
  } finally {
    await browser.close();
  }
}
async function checkLibrary(p, post, s) {
  const api = async (a, b = {}, status = 200) => {
    const [code, data] = await post(a, b);
    assert.equal(code, status, JSON.stringify(data).slice(0, 160));
    return data;
  };
  const {
    spaces: [{ id: space }],
  } = await api("init");
  const { id: page } = await api("save", {
    title: "Тестовая публикация",
    space,
    md: "## Команда\n\n| Продукт | Куратор |\n|---|---|\n| Nebula | Лидия |",
  });
  const q = "Nebula";
  const literal = await api("knowledge", { q, page, chat: true });
  assert.match(literal.sources[0].body, /Куратор — Лидия/);
  assert.equal(literal.sources[0].section, "Команда");
  assert.equal(literal.answer, "");
  const login = "kb" + Date.now(),
    password = crypto.randomUUID();
  await api("user", { login, password, name: "Тест знаний" });
  const person = (await api("users")).find((x) => x.login === login).id;
  const reader = await p.context().browser().newContext({ locale:"ru-RU" });
  const call = async (a, data = {}, code = 200) => {
    const r = await reader.request.post("http://127.0.0.1:4177/api/" + a, {
      headers: { origin: "http://127.0.0.1:4177" },
      data,
    });
    assert.equal(r.status(), code);
    return r.json();
  };
  try {
    await call("login", { login, password });
    await call("password", {
      current: password,
      password: crypto.randomUUID(),
    });
    await call("indexStatus", {}, 403);
    for (const a of [
      "backupStatus",
      "backupCheck",
      "backupSave",
      "backupRun",
      "backupVerify",
    ])
      await call(a, {}, 403);
    assert.equal(
      (await call("knowledge", { page, q, chat: true })).sources.length,
      0,
    );
    await api("role", { person, space, role: "reader" });
    const draftRequest = {
      space,
      page,
      rev: 1,
      kind: "proof",
      text: "Текст",
      revision: s.revision,
    };
    await api("writer", draftRequest, 403);
    s.config.library = true;
    for (const task of ["edit", "summary"])
      s.config.assignments[task] = {
        id: s.config.assignments.chat.id,
        model: "mock-" + task,
      };
    s.revision = (await api("aiSave", s)).revision;
    draftRequest.revision = s.revision;
    const summary = { ...draftRequest, published: true, kind: "summary" };
    await call("writer", draftRequest, 403);
    await call("writer", { ...summary, kind: "generate" }, 403);
    assert.equal((await call("writer", summary)).result, "**Резюме Nebula**");
    assert.equal((await api("writer", draftRequest)).result, "Исправлено");
    assert(
      (await api("writer", { ...draftRequest, text: "[Ссылка](#doc)" }))
        .warning,
    );
    assert.equal(
      (
        await api("writer", {
          ...draftRequest,
          kind: "generate",
          prompt: "Инструкция",
          text: "",
        })
      ).result,
      "## Инструкция",
    );
    await api("writer", { ...draftRequest, revision: 0 }, 409);
    await api("writer", { ...draftRequest, rev: 999 }, 409);
    console.log(
      "PASS writer permissions, routing, revision and link preservation",
    );
    for (let i = 0; i < 80; i++) {
      const x = await api("indexStatus", { retry: i === 0 });
      assert(!x.issue, x.issue);
      if (x.ready && x.ready === x.parts && x.total === x.indexed) break;
      await new Promise((r) => setTimeout(r, 160));
    }
    const guideReply = await call("knowledge", {help:true, q:"Как закрепить шапку таблицы?", chat:true, save:true});
    assert.equal(guideReply.answer, "Шапка [1]");
    assert(!guideReply.dialog && guideReply.sources.every(x=>x.help));
    const semantic = await call("knowledge", {
      q: "звездопыль",
      chat: true,
      save: true,
    });
    assert.equal(
      (await call("chatRead", { id: semantic.dialog })).turns.length,
      1,
    );
    await api("chatRead", { id: semantic.dialog }, 409);
    await api("chatDelete", { id: semantic.dialog });
    assert.equal((await call("chatList"))[0].id, semantic.dialog);
    await call(
      "knowledge",
      {
        q: "Nebula",
        chat: true,
        save: true,
        dialog: semantic.dialog,
        version: 0,
      },
      409,
    );
    assert.equal(semantic.semantic, true);
    assert.equal(semantic.sources[0].id, page);
    assert.match(semantic.answer, /Лидия \[1\]/);
    assert.equal(
      (await call("knowledge", { q: "Сколько Nebula", chat: true })).answer,
      "",
    );
    const counted = await call("knowledge", {
      page,
      q: "Сколько Nebula",
      chat: true,
    });
    assert.equal(counted.stats.matched, 1);
    const multiple = await api("knowledge", {
      q: "Сколько строк?",
      chat: true,
    });
    assert(multiple.choices.some((c) => c.id === page));
    const scoped = await api("knowledge", {
      space: space + 999,
      q: "Сколько строк?",
      chat: true,
    });
    assert(!scoped.choices && !scoped.sources.length);
    await p.click('.dialog button[aria-label="Закрыть"]');
    await p.click('button[aria-label="Спросить Doclio"]');
    await p.fill(".kb textarea", "звездопыль");
    await p.click(".kb button[type=submit]");
    await p.locator(".kbStream").waitFor({ timeout: 7000 });
    assert.equal(await p.locator(".kbStream strong").innerText(), "Лидия");
    await p.locator(".kbAnswer").waitFor();
    await p.click('.dialog button[aria-label="Закрыть"]');
    await p.click('button[aria-label="Спросить Doclio"]');
    await p.click(".kbActions button:first-child");
    await p.click('.kbHistory strong:has-text("звездопыль")');
    await p.locator(".kbAnswer").waitFor();
    assert.equal(await p.locator(".kbAnswer strong").innerText(), "Лидия");
    assert.equal(await p.locator(".kbAnswer h2").innerText(), "Контакты");
    assert.equal(await p.locator(".kbAnswer li").innerText(), "Куратор");
    assert.equal(await p.locator(".kbAnswer td code").innerText(), "[1]");
    assert.equal(await p.locator(".kbAnswer button").count(), 1);
    assert.equal(await p.locator(".kbAnswer script").count(), 0);
    await p.fill(".kb textarea", "И кто это?");
    await p.click(".kb button[type=submit]");
    await p.locator(".kbAnswer").nth(1).waitFor();
    const [thread] = await api("chatList");
    assert.equal(thread.version, 2);
    assert.equal((await api("chatRead", { id: thread.id })).turns.length, 2);
    await p.fill(".kb textarea", "Проверка отмены");
    await p.click(".kb button[type=submit]");
    await p.locator(".kbStream").waitFor({ timeout: 7000 });
    await p.click('button[aria-label="Остановить"]');
    await p.waitForTimeout(700);
    assert.equal((await api("chatRead", { id: thread.id })).turns.length, 2);
    await api("chatDelete", { id: thread.id });
    assert.equal((await api("chatList")).length, 0);
    console.log(
      "PASS streamed UTF-8, private history, reopen, context, deletion",
    );
    await p.screenshot({ path: "work/knowledge.png" });
    await p.locator(".kbAnswer button").first().click();
    await p.waitForURL("**/#" + page);
    // The hash changes before the document loads and sets the default chat scope.
    await p.locator(".reading").filter({ hasText: "Nebula" }).waitFor();
    await p.click('button[aria-label="Спросить Doclio"]');
    await p.fill(".kb textarea", "Сколько Nebula");
    await p.click(".kb button[type=submit]");
    await p.waitForSelector(".calcNumber");
    assert.equal(await p.locator(".calcNumber").innerText(), "1");
    await p.click('.dialog button[aria-label="Закрыть"]');
    await p.click(".meta .writerLaunch");
    await p.click(".writer .primary");
    await p.waitForSelector(".writerResult");
    assert.equal(
      await p.locator(".writerResult strong").innerText(),
      "Резюме Nebula",
    );
    await p.click('.dialog button[aria-label="Закрыть"]');
    const byName = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const publishedBefore = (await api("page", { id: page })).v.md;
    await byName("Редактировать");
    await p.locator(".writing .tiptap h2").first().click();
    await p
      .locator(".writing .tiptap h2")
      .first()
      .evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      });
    await p.waitForSelector(".floatFormat button[title]");
    await byName("AI-помощник");
    assert.match(await p.locator(".writerSource").innerText(), /Выделенный/);
    await byName("Исправить ошибки");
    await byName("Предложить правки");
    await byName("Заменить выделение");
    assert.equal(
      await p.locator(".writing .tiptap h2").first().innerText(),
      "Исправлено",
    );
    await byName("Отменить правку AI");
    await byName("Markdown");
    const old = await p.inputValue(".rawMD");
    await p.locator(".rawMD").evaluate((el) => el.setSelectionRange(3, 10));
    await byName("AI-помощник");
    await byName("Предложить правки");
    await p.waitForSelector(".writerResult");
    assert.equal(await p.inputValue(".rawMD"), old);
    await byName("Заменить выделение");
    assert.equal(
      await p.inputValue(".rawMD"),
      old.replace("Команда", "Исправлено"),
    );
    await byName("AI-помощник");
    await byName("Создать документацию");
    await p.fill(".writer textarea", "Инструкция");
    await byName("Сгенерировать");
    await byName("Добавить в конец");
    assert((await p.inputValue(".rawMD")).endsWith("## Инструкция"));
    assert.equal((await api("page", { id: page })).v.md, publishedBefore);
    await p.waitForSelector(".syncState:has-text('Сохранено на сервере')");
    p.once("dialog", (d) => d.accept());
    await byName("Отменить");
    await p.waitForSelector(".reading");
    console.log(
      "PASS visual selection, Markdown, undo, preview, generation, draft isolation",
    );

    const started = new Promise((r) => (notifyStart = r));
    const blocked = call(
      "knowledge",
      { q: "Nebula ожидание", chat: true, page },
      409,
    );
    await Promise.race([
      started,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(Error("No delayed chat request")),
          4500,
        ).unref(),
      ),
    ]);
    await api("role", { person, space, role: "" });
    releaseAnswer();
    await blocked;
    await call("chatRead", { id: semantic.dialog }, 409);
    assert.equal((await call("chatList"))[0].title, null);
    await call("chatDelete", { id: semantic.dialog });
    await call("writer", summary, 409);
    await call(
      "knowledge",
      {
        q: "Сколько Nebula",
        chat: true,
        table: counted.table,
        plan: counted.plan,
      },
      409,
    );
    await call("knowledge", { q, previous: semantic.sources }, 409);
    assert.equal((await call("knowledge", { q, page })).sources.length, 0);
    const long = await api("save", {
      space,
      title: "Длинная публикация",
      md: "Сервис работает. ".repeat(3200) + "Nebula",
    });
    assert.equal(
      (await api("writer", { ...summary, page: long.id, stream: false }))
        .result,
      "**Резюме Nebula**",
    );
    const digest = await p.request.post("http://127.0.0.1:4177/api/writer", {
      headers: { origin: "http://127.0.0.1:4177" },
      data: { ...summary, page: long.id, stream: true },
    });
    const frames = (await digest.text())
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    assert(frames.filter((x) => x.text?.includes("часть")).length >= 3);
    assert.equal(frames.at(-1).result.result, "**Резюме Nebula**");
    console.log("PASS summary includes last section beyond 48000 characters");
    await api("save", {
      space,
      id: page,
      rev: 1,
      title: "Тестовая публикация",
      md: "УникальныйЯкорь",
    });
    await api(
      "knowledge",
      {
        q: "Сколько Nebula",
        chat: true,
        table: counted.table,
        plan: counted.plan,
      },
      409,
    );
    assert.equal((await api("knowledge", { q, page })).sources.length, 0);
    assert.equal(
      (await api("knowledge", { q: "УникальныйЯкорь", page })).sources[0].rev,
      2,
    );
    await api("trash", { id: page, space, trash: true });
    assert.equal(
      (await api("knowledge", { q: "УникальныйЯкорь", page })).sources.length,
      0,
    );
    console.log(
      "PASS grounded chat, semantic retrieval, row headers, live revocation, revisions, trash",
    );
  } finally {
    releaseAnswer?.();
    await reader.close();
  }
}
