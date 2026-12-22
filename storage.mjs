/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Reserve a database for one edition before running any application migrations.
export async function bindEdition(db, name) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await bindInTransaction(client, name);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
export async function bindInTransaction(client, name) {
  await client.query("select pg_advisory_xact_lock(783721)");
  await client.query(
    "create table if not exists doclio_edition(singleton boolean primary key check(singleton),name text not null)",
  );
  const {
    rows: [current],
  } = await client.query("select name from doclio_edition where singleton");
  if (current && current.name !== name)
    throw Error("База другой редакции Doclio. Используйте отдельную базу.");
  if (name === "community") {
    const {
      rows: [state],
    } =
      await client.query(`select to_regclass('proposals') is not null or to_regclass('page_hits') is not null or exists(
      select 1 from information_schema.columns where table_schema=current_schema()
      and ((table_name='people' and column_name='ad_upn') or (table_name='spaces' and column_name='moderated'))) as incompatible`);
    if (state.incompatible)
      throw Error(
        "База содержит расширения Enterprise. Откройте её во внутренней сборке Doclio.",
      );
  }
  if (!current)
    await client.query("insert into doclio_edition values(true,$1)", [name]);
}
