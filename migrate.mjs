/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {agentSchema} from "./agents.mjs";
import { maintenanceSchema } from "./maintenance.mjs";
import { Client } from "pg";
import { randomBytes, createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { config, latest } from "./database.mjs";
import { bindInTransaction } from "./storage.mjs";
import { edition } from "./edition/server.mjs";
import { baseSchema } from "./baseline.mjs";
import { schema } from "./access.mjs";
import { librarySchema } from "./library.mjs";
import { aiSchema } from "./ai.mjs";
import { knowledgeSchema } from "./knowledge.mjs";
import { socialSchema } from "./social.mjs";
import { linksSchema, migrateLinks } from "./flow.mjs";
import { prepareFiles } from "./content.mjs";

if (process.argv.includes("--local") && !process.env.DB_APP_PASSWORD) {
  process.env.DB_APP_PASSWORD = randomBytes(32).toString("hex");
  appendFileSync(
    ".env",
    "\nDB_APP_PASSWORD=" + process.env.DB_APP_PASSWORD + "\n",
    { mode: 0o600 },
  );
}
const { user: role, password, ...network } = config();
if (!password || password.length < 24 || password === process.env.DB_PASSWORD)
  throw Error("Укажите отдельный DB_APP_PASSWORD, не менее 24 символов");
const db = new Client({
  ...network,
  user: "postgres",
  password: process.env.DB_PASSWORD,
});
const sql = async (stmt, ...args) => (await db.query(stmt, args)).rows;
// Append new steps. Do not edit the schema strings of a released migration.
const migrations = [
  {
    title: "core",
    steps: [
      baseSchema,
      schema,
      librarySchema,
      socialSchema,
      linksSchema,
      edition.schema || "select 1",
      prepareFiles,
      migrateLinks,
    ],
  },
  { title: "ai", steps: [aiSchema, knowledgeSchema] },
  { title: "maintenance", steps: [maintenanceSchema] },
  {title:"agents",steps:[agentSchema]},
  { title: "agent scopes and archived guide", steps: [`
create table agent_scopes(
 agent uuid references agent_keys on delete cascade,
 space int references spaces, writable boolean not null,
 primary key(agent,space)
);
insert into agent_scopes select id,space,writable from agent_keys;
update agent_requests a set result=a.result||jsonb_build_object('space',k.space)
 from agent_keys k where a.agent=k.id;
alter table agent_keys drop column space, drop column writable;

-- Keep original help pages and membership for release checks. Never hide a namesake workspace.
alter table spaces add column archived_guide boolean not null default false;
update spaces s set archived_guide=true where s.title='Справка Doclio'
 and exists(select 1 from pages where space=s.id)
 and not exists(select 1 from drafts where space=s.id)
 and not exists(select 1 from pages p where p.space=s.id and not exists(
   select 1 from events e where e.action='Начальное наполнение Doclio'
   and e.detail->>'space'=s.id::text and e.detail->>'id'=p.id::text
   and e.detail->>'key' ~ '^help-[0-9]+$'));
alter view rights rename to membership_roles;
create view rights as select r.* from membership_roles r
 join spaces s on s.id=r.space where not s.archived_guide;
`] },
];
if (migrations.length !== latest) throw Error("Проверьте номер схемы");
async function permissions() {
  const [existing] = await sql(
    "select rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls or exists(select from pg_auth_members where member=r.oid) elevated,shobj_description(oid,'pg_authid') label from pg_roles r where rolname=$1",
    role,
  );
  if (
    existing &&
    (existing.elevated ||
      existing.label !== "Doclio runtime " + network.database)
  )
    throw Error("Имя роли занято или роль имеет лишние права");
  if (!existing) {
    await sql(
      "create role " +
        role +
        " login nosuperuser nocreatedb nocreaterole noinherit",
    );
    await sql(
      "comment on role " +
        role +
        " is 'Doclio runtime " +
        network.database +
        "'",
    );
  }
  await sql("select set_config('doclio.password',$1,true)", password);
  await sql(
    "do $$ begin execute format('alter role %I password %L','" +
      role +
      "',current_setting('doclio.password')); end $$",
  );
  await sql("revoke create on schema public from public");
  await sql("grant usage on schema public to " + role);
  await sql(
    "grant select on doclio_schema,doclio_edition,doclio_migrations,rights to " +
      role,
  );
  const tables =
    "people,sessions,spaces,members,pages,uploads,teams,roster,grants_team,folders,discussion,watching,inbox,blueprints,drafts,catalogue,internal_links,page_files,ai_settings,passages,ai_dialogs,maintenance_policy,maintenance_jobs,agent_keys,agent_requests,agent_drafts,agent_scopes" +
    (edition.runtimeTables || "");
  await sql("grant select,insert,update,delete on " + tables + " to " + role);
  await sql("grant select,insert on events to " + role);
  const seqs = await sql(
    "select pg_get_serial_sequence('public.'||quote_ident(table_name),column_name) seq from information_schema.columns where table_schema='public' and table_name=any($1) and column_default like 'nextval(%'",
    (tables + ",events").split(","),
  );
  for (const { seq } of seqs)
    if (seq) await sql("grant usage,select on sequence " + seq + " to " + role);
}
await db.connect();
try {
  await sql("begin");
  await sql("set local lock_timeout='12s'");
  await sql("set local search_path=public,pg_catalog");
  await bindInTransaction(db, edition.name);
  await sql(
    "create table if not exists doclio_schema(version int primary key, title text not null, checksum text not null, applied_at timestamptz not null default now())",
  );
  const done = await sql("select * from doclio_schema order by version");
  if (done.length > latest)
    throw Error("Схема новее приложения. Используйте совместимую копию.");
  for (const [i, { title, steps }] of migrations.entries()) {
    const version = i + 1;
    const checksum = createHash("sha256")
      .update(steps.map(String).join("\n").replaceAll("\r\n", "\n"))
      .digest("hex");
    if (done[i]) {
      if (done[i].version !== version || done[i].checksum !== checksum)
        throw Error("Расхождение миграции " + version);
      continue;
    }
    for (const step of steps)
      await (typeof step === "string" ? sql(step) : step(sql));
    await sql(
      "insert into doclio_schema(version,title,checksum) values($1,$2,$3)",
      version,
      title,
      checksum,
    );
  }
  await permissions();
  await sql("commit");
  console.log(
    "Doclio",
    edition.name,
    "schema",
    latest,
    "applied",
    latest - done.length,
  );
} catch (e) {
  await sql("rollback");
  throw e;
} finally {
  await db.end();
}
