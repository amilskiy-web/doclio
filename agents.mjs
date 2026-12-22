/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { library } from "./library.mjs";
import { folderPath } from "./access.mjs";
export const agentSchema = `
create table agent_keys(id uuid primary key,person int not null references people,space int not null references spaces,label text not null,digest text unique not null,writable boolean not null,expires timestamptz not null,revoked timestamptz,last_used timestamptz);
create table agent_requests(agent uuid references agent_keys,request uuid,fingerprint text not null,result jsonb not null,primary key(agent,request));
create table agent_drafts(key uuid primary key,agent uuid not null references agent_keys);
create index agent_owner on agent_keys(person);
`;
const hash = (s) => createHash("sha256").update(s).digest("hex");
function requireOk(ok, message = "Нет доступа", status = 403) {
  if (!ok) throw Object.assign(Error(message), { status });
}
const parse = (schema, v) => {
  const r = schema.safeParse(v);
  requireOk(r.success, "Проверьте параметры запроса", 400);
  return r.data;
};
async function transaction(db, fn) {
  const c = await db.connect(),
    sql = async (q, ...a) => (await c.query(q, a)).rows;
  try {
    await sql("begin");
    await sql("select pg_advisory_xact_lock(783721)");
    const r = await fn(sql);
    await sql("commit");
    return r;
  } catch (e) {
    await sql("rollback");
    throw e;
  } finally {
    c.release();
  }
}
async function audit(sql, person, action, detail) {
  await sql(
    "insert into events(actor,action,detail) values($1,$2,$3)",
    person,
    action,
    JSON.stringify(detail),
  );
}
export function keys(db, a, b, u, session) {
  return transaction(db, async (sql) => {
    requireOk(
      (
        await sql(
          "select 1 from people join sessions on id=person where token=$1 and person=$2 and expires>now() and not blocked and not must_change",
          session,
          u.id,
        )
      ).length,
    );
    if (a === "agentList")
      return sql(
        `select k.id,k.label,k.expires,k.last_used,
          jsonb_agg(jsonb_build_object('space',s.space,'writable',s.writable) order by s.space) scopes
         from agent_keys k join agent_scopes s on s.agent=k.id
         where k.person=$1 and k.revoked is null and k.expires>now()
         group by k.id order by k.expires desc`,
        u.id,
      );
    if (a === "agentRevoke") {
      const [k] = await sql(
        "update agent_keys set revoked=now() where id=$1 and person=$2 and revoked is null returning id,label",
        parse(z.uuid(), b.id),
        u.id,
      );
      requireOk(k);
      await audit(sql, u.id, "Отзыв доступа API", k);
      return {};
    }
    const grant = z.strictObject({
      space: z.number().int().positive().max(2147483647),
      writable: z.boolean(),
    });
    const scopes = z
      .array(grant)
      .min(1)
      .refine((xs) => new Set(xs.map((x) => x.space)).size === xs.length);
    const creating = a === "agentCreate";
    // Also accept requests from clients predating multi-space keys.
    if (creating && b.scopes === undefined) {
      const { space, writable, ...rest } = b;
      b = { ...rest, scopes: [{ space, writable }] };
    }
    const input = parse(
      creating
        ? z.strictObject({
            label: z.string().trim().min(1).max(64),
            days: z.number().int().min(1).max(90),
            scopes,
          })
        : z.strictObject({ id: z.uuid(), scopes }),
      b,
    );
    const grants = JSON.stringify(input.scopes);
    const [invalid] = await sql(
      `select 1 from jsonb_to_recordset($2) g(space int,writable boolean)
      left join rights r on r.space=g.space and r.person=$1
      where r.role is null or (g.writable and r.role='reader') limit 1`,
      u.id,
      grants,
    );
    requireOk(!invalid);
    const id = creating ? randomUUID() : input.id;
    let token;
    if (creating) {
      token = "doclio_" + randomBytes(32).toString("hex");
      await sql(
        "insert into agent_keys(id,person,label,digest,expires) values($1,$2,$3,$4,now()+$5::int*interval '1 day')",
        id,
        u.id,
        input.label,
        hash(token),
        input.days,
      );
    } else {
      const [owned] = await sql(
        "select 1 from agent_keys where id=$1 and person=$2 and revoked is null and expires>now() for update",
        id,
        u.id,
      );
      requireOk(owned);
      await sql("delete from agent_scopes where agent=$1", id);
    }
    await sql(
      "insert into agent_scopes select $1,space,writable from jsonb_to_recordset($2) g(space int,writable boolean)",
      id,
      grants,
    );
    await audit(
      sql,
      u.id,
      creating ? "Выдача доступа API" : "Изменение доступа API",
      { id, ...input },
    );
    return { token, id };
  });
}
const uuid = z.uuid(),
  rev = z.number().int().positive(),
  title = z.string().trim().min(1).max(1000),
  md = z.string().max(2000000),
  note = z.string().max(1000).optional();
const operations = {
  list_spaces: [
    "get",
    "/spaces",
    "Показать доступные пространства и права",
    {},
  ],
  search_documents: [
    "get",
    "/documents",
    "Поиск в опубликованных документах, до 50 результатов",
    {
      space: z.coerce
        .number()
        .int()
        .positive()
        .max(2147483647)
        .optional()
        .describe("ID пространства. По умолчанию поиск во всех разрешённых."),
      q: z.string().max(250).optional(),
      offset: z.coerce.number().int().min(0).max(100000).optional(),
    },
  ],
  get_document: [
    "get",
    "/documents/{id}",
    "Прочитать опубликованный Markdown и номер версии",
    { id: uuid },
  ],
  get_draft: [
    "get",
    "/drafts/{id}",
    "Прочитать черновик этого агента",
    { id: uuid },
  ],
  create_draft: [
    "post",
    "/drafts",
    "Создать личный черновик. Для правки указать documentId и baseRev. requestId — UUID операции.",
    {
      requestId: uuid,
      space: rev
        .max(2147483647)
        .optional()
        .describe(
          "ID пространства для новой страницы. Обязательно, если разрешено несколько пространств.",
        ),
      documentId: uuid.optional(),
      baseRev: rev.optional(),
      title,
      md,
      folder: z.string().max(1200).optional(),
      note,
    },
  ],
  update_draft: [
    "put",
    "/drafts/{id}",
    "Обновить черновик с проверкой draftRev и версии публикации",
    { id: uuid, requestId: uuid, draftRev: rev, title, md, note },
  ],
  patch_draft: [
    "patch",
    "/drafts/{id}",
    "Заменить одно точное уникальное совпадение Markdown, например раздел или строку таблицы",
    {
      id: uuid,
      requestId: uuid,
      draftRev: rev,
      find: z.string().min(1).max(50000),
      replace: z.string().max(50000),
    },
  ],
};
const schema = (name) => z.strictObject(operations[name][3]);
const write = (name) => operations[name][0] !== "get";
async function principal(sql, digest, edition) {
  const grants = await sql(
    "select k.id,g.space,k.person,k.label,g.writable and r.role<>'reader' as write,s.title," +
      (edition.identityField ?? "false as domain") +
      " from agent_keys k join people p on p.id=k.person join agent_scopes g on g.agent=k.id join rights r on r.person=k.person and r.space=g.space join spaces s on s.id=g.space where k.digest=$1 and k.expires>now() and k.revoked is null and not p.blocked and not p.must_change order by g.space",
    digest,
  );
  const [k] = grants;
  requireOk(
    k && (!edition.sessionAllowed || edition.sessionAllowed(k)),
    "Токен недействителен",
    401,
  );
  return {
    id: k.id,
    person: k.person,
    label: k.label,
    grants,
    write: grants.some((g) => g.write),
  };
}
async function perform(sql, k, name, b) {
  const { person, grants } = k;
  const readable = grants.map((g) => g.space);
  if (name === "list_spaces")
    return {
      spaces: grants.map((g) => ({
        id: g.space,
        title: g.title,
        access: g.write ? "drafts" : "read",
      })),
    };
  if (name === "search_documents") {
    requireOk(!b.space || readable.includes(b.space));
    return library("search", b, person, sql, requireOk, readable);
  }
  async function page(id) {
    const [p] = await sql(
      "select p.id,p.space,p.rev,p.folder,c.body md,c.meta->>'title' title,c.meta->'tags' tags from pages p join catalogue c using(id) where p.id=$1 and p.space=any($2::int[]) and not trash",
      id,
      readable,
    );
    requireOk(p, "Документ не найден", 404);
    return p;
  }
  if (name === "get_document") return page(b.id);
  requireOk(k.write);
  let saved;
  if (b.id) {
    const [row] = await sql(
      "select d.data from drafts d join agent_drafts a using(key) where d.person=$1 and d.space=any($2::int[]) and a.agent=$3 and d.key=$4",
      person,
      grants.filter((g) => g.write).map((g) => g.space),
      k.id,
      b.id,
    );
    requireOk(row, "Черновик не найден", 404);
    saved = row.data;
  }
  const id = saved?.id || b.documentId,
    base = id ? await page(id) : null;
  const space =
    saved?.space ??
    base?.space ??
    b.space ??
    (grants.length === 1 ? grants[0].space : null);
  requireOk(space, "Укажите пространство для нового черновика", 400);
  requireOk(grants.some((g) => g.space === space && g.write));
  requireOk(
    (!b.space || b.space === space) && (!base || base.space === space),
    "Пространство документа изменилось",
    409,
  );
  if (name === "get_draft") return saved;
  const fingerprint = hash(JSON.stringify([name, b]));
  const [old] = await sql(
    "select fingerprint,result from agent_requests where agent=$1 and request=$2",
    k.id,
    b.requestId,
  );
  if (old) {
    requireOk(
      old.fingerprint === fingerprint && old.result.space === space,
      "Этот requestId уже использован",
      409,
    );
    return old.result;
  }
  if (saved)
    requireOk(saved.draftRev === b.draftRev, "Черновик изменился", 409);
  else
    requireOk(
      Boolean(b.documentId) === Boolean(b.baseRev),
      "Укажите documentId и baseRev вместе",
      400,
    );
  if (base)
    requireOk(
      base.rev === (saved?.rev ?? b.baseRev) &&
        (!saved || saved.baseFolder === base.folder),
      "Публикация или папка изменились",
      409,
    );
  const key = saved?.draftId || randomUUID();
  let body = b.md;
  if (name === "patch_draft") {
    const pos = saved.md.indexOf(b.find);
    requireOk(
      pos >= 0 && pos === saved.md.lastIndexOf(b.find),
      "Фрагмент отсутствует или неоднозначен",
      409,
    );
    body =
      saved.md.slice(0, pos) + b.replace + saved.md.slice(pos + b.find.length);
  }
  requireOk(
    Buffer.byteLength(body) <= 2500000,
    "Слишком большой документ",
    413,
  );
  const data = {
    ...saved,
    id,
    space,
    rev: base?.rev || 0,
    baseFolder: base?.folder,
    folder: saved?.folder ?? folderPath(b.folder ?? base?.folder),
    title: b.title ?? saved?.title,
    md: body,
    tags: saved?.tags ?? base?.tags ?? [],
    draftId: key,
    draftRev: (saved?.draftRev || 0) + 1,
    note: b.note ?? saved?.note ?? "Агент " + k.label,
    agentName: k.label,
  };
  if (saved)
    await sql(
      "update drafts set data=$1,updated=now() where person=$2 and key=$3",
      JSON.stringify(data),
      person,
      key,
    );
  else {
    await sql(
      "insert into drafts(person,space,key,page,data) values($1,$2,$3,$4,$5)",
      person,
      space,
      key,
      id ?? null,
      JSON.stringify(data),
    );
    await sql("insert into agent_drafts values($1,$2)", key, k.id);
  }
  const result = {
    space,
    draftId: key,
    draftRev: data.draftRev,
    baseRev: data.rev,
  };
  await sql(
    "insert into agent_requests values($1,$2,$3,$4)",
    k.id,
    b.requestId,
    fingerprint,
    JSON.stringify(result),
  );
  return result;
}

function spec() {
  const paths = {};
  for (const [name, [verb, path, summary]] of Object.entries(operations)) {
    const body = z.toJSONSchema(schema(name), { io: "input" });
    delete body.$schema;
    const parameters = [];
    for (const [key, value] of Object.entries(body.properties)) {
      if (key === "id" || verb === "get") {
        parameters.push({
          in: key === "id" ? "path" : "query",
          name: key,
          schema: value,
          required: body.required?.includes(key) ?? false,
        });
        delete body.properties[key];
      }
    }
    if (body.required) body.required = body.required.filter((k) => k !== "id");
    const responses = {
      200: {
        description: "OK",
        content: { "application/json": { schema: { type: "object" } } },
      },
      400: { description: "Ошибка параметров" },
      401: { description: "Требуется токен" },
      403: { description: "Нет доступа" },
      404: { description: "Объект недоступен" },
      409: { description: "Конфликт версии или операции" },
    };
    (paths[path] ??= {})[verb] = {
      operationId: name,
      summary,
      parameters,
      responses,
      ...(write(name)
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: body } },
            },
          }
        : {}),
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "Doclio API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    },
    paths,
  };
}
export function installAgents(app, db, edition, origin) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const host = req.get("host") || "";
    if (!origin && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host))
      return res.sendStatus(403);
    if (req.get("origin") && req.get("origin") !== (origin || "http://" + host))
      return res.sendStatus(403);
    next();
  });
  router.get("/api/v1/openapi.json", (_, res) => res.json(spec()));
  router.use(async (req, res, next) => {
    const match = /^Bearer (doclio_[a-f0-9]{64})$/i.exec(
      req.get("authorization") || "",
    );
    if (!match)
      return res
        .set("WWW-Authenticate", "Bearer")
        .status(401)
        .json({ error: "Требуется токен" });
    const digest = hash(match[1]);
    const principalNow = await principal(
      async (q, ...a) => (await db.query(q, a)).rows,
      digest,
      edition,
    );
    req.drafts = principalNow.write;
    req.invoke = (name, args) =>
      transaction(db, async (sql) => {
        const k = await principal(sql, digest, edition);
        const b = parse(schema(name), args);
        const result = await perform(sql, k, name, b);
        await sql("update agent_keys set last_used=now() where id=$1", k.id);
        await audit(sql, k.person, "API · " + name, {
          agent: k.label,
          key: k.id,
          space: result.space ?? b.space,
          spaces:
            name === "search_documents" && !b.space
              ? k.grants.map((g) => g.space)
              : undefined,
          id: b.id || result.draftId,
          request: b.requestId,
        });
        return result;
      });
    next();
  });
  router.use(express.json({ limit: "6mb" }));
  for (const [name, [verb, path]] of Object.entries(operations)) {
    router[verb]("/api/v1" + path.replace("{id}", ":id"), async (req, res) => {
      const args = write(name) ? req.body : req.query;
      requireOk(
        args &&
          typeof args === "object" &&
          !Array.isArray(args) &&
          !("id" in args),
        "Проверьте параметры",
        400,
      );
      res.json(await req.invoke(name, { ...args, ...req.params }));
    });
  }
  router.post("/mcp", async (req, res) => {
    const server = new McpServer({ name: "doclio", version: "1.0.0" });
    for (const [name, [, , description]] of Object.entries(operations)) {
      if (!req.drafts && name.includes("draft")) continue;
      server.registerTool(
        name,
        {
          description,
          inputSchema: schema(name),
          annotations: {
            readOnlyHint: !write(name),
            destructiveHint: false,
            openWorldHint: false,
          },
        },
        async (args) => {
          try {
            const data = await req.invoke(name, args);
            return {
              structuredContent: data,
              content: [{ type: "text", text: JSON.stringify(data) }],
            };
          } catch (e) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: e.status ? e.message : "Операция недоступна",
                },
              ],
            };
          }
        },
      );
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => server.close().catch(() => {}));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  router.all("/mcp", (_, res) => res.set("Allow", "POST").sendStatus(405));
  router.use((req, res) => res.sendStatus(404));
  router.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    if (e.status === 401) res.set("WWW-Authenticate", "Bearer");
    if (!e.status) console.error("Doclio API", e.code || e.name);
    res.status(e.status || 500).json({
      error: e.type
        ? "Ошибка формата запроса"
        : e.status
          ? e.message
          : "Ошибка сервера",
    });
  });
  app.use((req, res, next) =>
    /^\/(api\/v1|mcp)(\/|$)/.test(req.path) ? router(req, res, next) : next(),
  );
}
