/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { edition } from "./edition/server.mjs";
import { marked } from "marked";

// Only Markdown links and images count. Code examples are not references.
export function inspectContent(md, check) {
  const files = new Set();
  if (!md?.includes("/api/file/") && !(check && /<br\s*\/?>/i.test(md)))
    return [];
  const tokens = marked.lexer(md);
  marked.walkTokens(tokens, (t) => {
    if (t.type === "image" || t.type === "link") {
      const match =
        /^\/api\/file\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:[?#]|$)/i.exec(
          t.href,
        );
      if (match) files.add(match[1].toLowerCase());
    }
    if (check && t.type === "table") {
      [t.header, ...t.rows].forEach((row, r) =>
        row.forEach((cell, c) => {
          marked.walkTokens(cell.tokens ?? [], (part) => {
            if (part.type === "html" && /^<br\s*\/?>$/i.test(part.raw))
              check(
                false,
                "Строка " +
                  (r + 1) +
                  ", столбец " +
                  (c + 1) +
                  ". Уберите перенос внутри ячейки.",
                400,
              );
          });
        }),
      );
    }
  });
  return [...files];
}

export async function fileRefs(sql, page, rev, files) {
  if (files.length)
    await sql(
      "insert into page_files(page,rev,upload) select $1,$2,unnest($3::uuid[]) on conflict do nothing",
      page,
      rev,
      files,
    );
}

export async function prepareFiles(sql) {
  await sql(
    "alter table uploads add column if not exists uploader integer references people",
  );
  const [existing] = await sql("select to_regclass('page_files') as name");
  if (!existing.name) {
    await sql(
      "create table page_files(page uuid references pages on delete cascade,rev int, upload uuid,primary key(page,rev,upload));create index file_usage on page_files(upload)",
    );
    const rows = await sql(
      "select id from pages where versions::text like '%/api/file/%'",
    );
    for (const { id } of rows) {
      const [{ versions }] = await sql(
        "select versions from pages where id=$1",
        id,
      );
      for (const [i, v] of versions.entries())
        await fileRefs(sql, id, i + 1, inspectContent(v.md));
    }
  }
}

export const readableFiles = String.raw`
select f.id from uploads f join rights r on r.space=f.space
where r.person=$1 and f.id=any($2::uuid[]) and (
  exists(select 1 from page_files x join pages p on p.id=x.page
         where x.upload=f.id and p.space=f.space and not p.trash
         and (p.rev=x.rev or r.role<>'reader'))
  or (r.role<>'reader' and not exists(select 1 from page_files x where x.upload=f.id) and (
       f.uploader=r.person or
       (f.uploader is null and exists(select 1 from drafts d where d.space=f.space and d.person=r.person and position('/api/file/'||f.id::text in d.data->>'md')>0))${edition.fileRule ?? ""}
  ))
)`;
