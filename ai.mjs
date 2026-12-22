/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isIPv4 } from "node:net";
export const aiSchema =
  "create table if not exists ai_settings(singleton boolean primary key check(singleton), revision int not null, config jsonb not null)";
const tasks = ["chat", "embeddings", "summary", "edit"];
export function targets() {
  const out = [];
  for (const zone of ["local", "cloud"]) {
    for (const raw of (
      process.env["AI_" + zone.toUpperCase() + "_URLS"] || ""
    ).split(",")) {
      if (!raw.trim()) continue;
      try {
        const u = new URL(raw.trim());
        if (u.username || u.password || u.search || u.hash) continue;
        const privateIP =
          isIPv4(u.hostname) &&
          /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname);
        if (
          zone === "local"
            ? !privateIP || !["http:", "https:"].includes(u.protocol)
            : u.protocol !== "https:"
        )
          continue;
        const url = u.href.replace(/\/+$/, "");
        if (!out.some((t) => t.url === url)) out.push({ url, zone });
      } catch {}
    }
  }
  return out;
}
function keyFor(url) {
  let keys;
  try {
    keys = JSON.parse(process.env.AI_KEYS || "{}");
  } catch {
    throw Error("Проверьте формат AI_KEYS");
  }
  return typeof keys?.[url] === "string" ? keys[url] : "";
}
function normalize(b, check) {
  check(
    ["off", "local", "cloud"].includes(b.mode) &&
      Array.isArray(b.connections) &&
      b.connections.length <= 16,
    "Проверьте режим и подключения",
    400,
  );
  const list = targets();
  const ids = new Set();
  const connections = b.connections.map((c) => {
    check(
      c &&
        typeof c.id === "string" &&
        /^[\w-]{1,64}$/.test(c.id) &&
        !ids.has(c.id) &&
        typeof c.name === "string" &&
        c.name.trim() &&
        c.name.length <= 80 &&
        Number.isInteger(c.timeout) &&
        c.timeout >= 2 &&
        c.timeout <= 120,
      "Заполните название и тайм-аут от 2 до 120 секунд",
      400,
    );
    ids.add(c.id);
    const target = list.find((t) => t.url === c.url);
    check(
      target || (!c.enabled && typeof c.url === "string" && c.url.length < 512),
      "Адрес не разрешён сервером",
      400,
    );
    return {
      id: c.id,
      name: c.name.trim(),
      url: c.url,
      enabled: c.enabled === true,
      timeout: c.timeout,
    };
  });
  const assignments = {};
  for (const task of tasks) {
    const row = b.assignments?.[task];
    if (!row?.id) continue;
    const c = connections.find((c) => c.id === row.id);
    check(
      c && typeof row.model === "string" && row.model.length <= 200,
      "Проверьте назначение модели",
      400,
    );
    assignments[task] = { id: c.id, model: row.model.trim() };
  }
  return {
    mode: b.mode,
    connections,
    assignments,
    library: b.library === true,
  };
}
export function resolve(c, config, check) {
  const target = targets().find((t) => t.url === c?.url);
  check(
    target && c.enabled && config.mode !== "off",
    "Подключение отключено или адрес недоступен",
    403,
  );
  check(
    target.zone === "local" || config.mode === "cloud",
    "Внешние запросы запрещены",
    403,
  );
  return c;
}
export async function request(c, path, body, cancel, onText) {
  const key = keyFor(c.url);
  const r = await fetch(c.url + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.any([
      AbortSignal.timeout(c.timeout * 1000),
      ...(cancel ? [cancel] : []),
    ]),
    headers: {
      ...(key ? { Authorization: "Bearer " + key } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    await r.body?.cancel();
    throw Error(
      [401, 403].includes(r.status)
        ? "Нет доступа"
        : [404, 405, 501].includes(r.status)
          ? "Операция недоступна"
          : "Ошибка API " + r.status,
    );
  }
  if (
    onText &&
    /text\/event-stream/i.test(r.headers.get("content-type") || "")
  ) {
    let answer = "",
      pending = "",
      size = 0,
      done = false;
    const decoder = new TextDecoder();
    async function line(raw) {
      if (!raw.startsWith("data:")) return;
      const data = raw.slice(5).trim();
      if (data === "[DONE]") {
        done = true;
        return;
      }
      if (!data) return;
      const frame = JSON.parse(data);
      if (frame.error) throw Error("Ошибка потока");
      const choice = frame.choices?.[0];
      if (choice?.finish_reason && choice.finish_reason !== "stop")
        throw Error("Ответ прерван");
      if (choice?.finish_reason === "stop") done = true;
      const delta = choice?.delta?.content;
      if (typeof delta === "string" && delta) {
        answer += delta;
        if (answer.length > 6000) throw Error("Ответ слишком длинный");
        await onText(answer);
      }
    }
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > 2000000) throw Error("Слишком большой ответ");
      const lines = (pending + decoder.decode(chunk, { stream: true })).split(
        "\n",
      );
      pending = lines.pop();
      for (const raw of lines) await line(raw);
    }
    await line(pending + decoder.decode());
    if (!done) throw Error("Поток прерван");
    return { choices: [{ message: { content: answer } }] };
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of r.body) {
    size += chunk.length;
    if (size > 2_000_000) throw Error("Слишком большой ответ");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString();
  if (body?.stream && !onText) {
    const frames = text
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter((s) => s && s !== "[DONE]");
    if (!frames.some((f) => JSON.parse(f).choices?.[0]?.delta?.content))
      throw Error("Поток не подтверждён");
    return true;
  }
  return JSON.parse(text);
}
async function probe(fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    const error =
      e.name === "TimeoutError"
        ? "Тайм-аут"
        : /^(Нет доступа|Операция недоступна|Ошибка API \d+|Слишком большой ответ|Поток не подтверждён|Неверный формат)$/.test(
              e.message,
            )
          ? e.message
          : "Нет соединения или неверный ответ";
    return { ok: false, error };
  }
}
export async function aiAction(action, b, u, query, check) {
  check(u.admin);
  const [row] = await query(
    "select revision,config from ai_settings where singleton",
  );
  const config = row?.config || {
    mode: "off",
    connections: [],
    assignments: {},
  };
  const revision = row?.revision || 0;
  const view = (config, revision) => ({
    config,
    revision,
    targets: targets().map((t) => ({ ...t, key: !!keyFor(t.url) })),
  });
  if (action === "aiSettings") return view(config, revision);
  check(
    b.revision === revision,
    "Настройки изменились. Откройте их заново.",
    409,
  );
  if (action === "aiSave") {
    const next = normalize(b.config || {}, check);
    const [saved] = await query(
      "insert into ai_settings values(true,1,$1) on conflict(singleton) do update set revision=ai_settings.revision+1,config=excluded.config where ai_settings.revision=$2 returning revision",
      JSON.stringify(next),
      revision,
    );
    check(saved, "Настройки изменились. Откройте их заново.", 409);
    return view(next, saved.revision);
  }
  if (action === "aiModels") {
    const c = resolve(
      config.connections.find((c) => c.id === b.id),
      config,
      check,
    );
    return probe(async () => {
      const data = (await request(c, "/models")).data;
      if (!Array.isArray(data)) throw Error("Неверный формат");
      return data
        .map((x) => x?.id)
        .filter(
          (x) =>
            typeof x === "string" &&
            x.length <= 200 &&
            (!keyFor(c.url) || !x.includes(keyFor(c.url))),
        )
        .slice(0, 200);
    });
  }
  check(tasks.includes(b.task), "Неизвестная задача", 400);
  const assignment = config.assignments[b.task];
  check(assignment?.model, "Введите ID модели и сохраните", 400);
  const c = resolve(
    config.connections.find((c) => c.id === assignment.id),
    config,
    check,
  );
  const model = assignment.model;
  return probe(async () => {
    if (b.task === "embeddings") {
      const v = (
        await request(c, "/embeddings", { model, input: ["Doclio QA"] })
      ).data?.[0]?.embedding;
      if (!Array.isArray(v) || !v.length || !v.every(Number.isFinite))
        throw Error("Неверный формат");
      return v.length + " измерений";
    }
    const stream = b.stream === true;
    const result = await request(c, "/chat/completions", {
      model,
      stream,
      messages: [{ role: "user", content: "Reply only OK" }],
      max_tokens: 32,
    });
    if (!stream && !result.choices?.[0]?.message?.content?.trim())
      throw Error("Неверный формат");
    return "Работает";
  });
}
