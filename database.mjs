/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Pool } from "pg";
export const latest = 5;
export function config() {
  const database = process.env.TEST_DB || "postgres";
  if (!/^(postgres|(?:checks|search_checks|editions)_\d+)$/.test(database))
    throw Error("Неизвестная тестовая БД");
  const user =
    database === "postgres" ? "doclio_app" : "doclio_app_" + database;
  return {
    host: process.env.CONTAINER ? "db" : "127.0.0.1",
    port: process.env.CONTAINER ? 5432 : 5487,
    database,
    user,
    password: process.env.DB_APP_PASSWORD,
  };
}
export async function runtimeDatabase(name) {
  delete process.env.DB_PASSWORD;
  const params = config();
  if (!params.password)
    throw Error("Нет DB_APP_PASSWORD. Выполните npm run migrate.");
  const pool = new Pool(params);
  try {
    const {
      rows: [state],
    } = await pool.query(`select name,
 (select array_agg(version order by version) from doclio_schema) versions,
 has_schema_privilege(current_user,'public','CREATE') or has_table_privilege(current_user,'doclio_schema','UPDATE') or
 (select rolsuper or rolcreatedb or rolcreaterole or rolbypassrls from pg_roles where rolname=current_user) elevated
 from doclio_edition where singleton`);
    if (
      state?.name !== name ||
      state.versions?.join() !==
        Array.from({ length: latest }, (_, i) => i + 1).join() ||
      state.elevated
    )
      throw Error(
        "Проверьте редакцию, версию схемы и права роли. Выполните миграции.",
      );
    return pool;
  } catch (err) {
    await pool.end();
    throw err;
  }
}
