/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
export const linksSchema =
  "create table if not exists internal_links(source uuid references pages on delete cascade,target uuid,primary key(source,target));";
export async function indexLinks(sql, id, md) {
  const targets = [
    ...new Set(
      [
        ...md
          .replace(/^\s*[\x60~]{3}.*?^\s*[\x60~]{3}\s*$/gms, "")
          .matchAll(
            /\]\(\s*#([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\s*\)/gi,
          ),
      ].map((m) => m[1].toLowerCase()),
    ),
  ].filter((x) => x !== id);
  await sql("delete from internal_links where source=$1", id);
  if (targets.length)
    await sql(
      "insert into internal_links select $1,unnest($2::uuid[])",
      id,
      targets,
    );
}
export async function migrateLinks(sql) {
  await sql(
    "create table if not exists doclio_migrations(tag text primary key)",
  );
  if (
    (
      await sql(
        "insert into doclio_migrations values('links1') on conflict do nothing returning tag",
      )
    ).length
  ) {
    for (const row of await sql("select id,body from catalogue"))
      await indexLinks(sql, row.id, row.body);
  }
}
export async function related(b, u, sql) {
  return sql(
    `select p.id,p.space,p.folder,c.meta->>'title' title,l.source=$1 outgoing
from internal_links l join pages p on p.id=case when l.source=$1 then l.target else l.source end
join catalogue c on c.id=p.id join rights r on r.space=p.space and r.person=$2
where (l.source=$1 or l.target=$1) and not p.trash and exists(select 1 from pages t join rights using(space) where t.id=$1 and person=$2 and not trash) order by title`,
    b.id,
    u.id,
  );
}
