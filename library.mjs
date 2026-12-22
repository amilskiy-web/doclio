/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
export const librarySchema = String.raw`
create extension if not exists pg_trgm;
create table if not exists drafts(person int references people,space int references spaces, key uuid, page uuid references pages on delete cascade, data jsonb not null, updated timestamptz default now(),primary key(person,key));
create table if not exists catalogue(id uuid primary key references pages on delete cascade,meta jsonb,body text,plain text,words tsvector);
create or replace function doc_tabular(bodytext text) returns boolean language sql immutable as $$
select count(*) filter (where line ~ '^\s*\|.*\|') > 0
and count(*) filter (where line !~ '^\s*(\||#{1,6}\s|\*\*.*\*\*\s*$)') = 0
from regexp_split_to_table(bodytext, '\n') line
where line ~ '\S'
$$;
create or replace function index_doc() returns trigger language plpgsql as $$
declare v jsonb:=new.versions->-1;
bodytext text:=v->>'md';
txt text:=lower(concat_ws(' ',v->>'title',v->>'tags',bodytext));
vec tsvector;
begin
begin
vec:=to_tsvector('russian',replace(txt,'ё','е'));
exception when program_limit_exceeded then vec:=''::tsvector;
end;
insert into catalogue values(new.id,(v-'md'-'source')||jsonb_build_object('tabular',doc_tabular(bodytext)),bodytext,txt,vec)
on conflict(id) do update set meta=excluded.meta,body=excluded.body,plain=excluded.plain,words=excluded.words;
return new;
end $$;
create or replace trigger doc_index after insert or update of versions on pages for each row execute function index_doc();
update pages p set versions=versions where not exists(select 1 from catalogue c where c.id=p.id);
update pages p set versions=versions from catalogue c where c.id=p.id and (c.meta->>'tabular')::boolean and not doc_tabular(c.body);
create index if not exists doc_words on catalogue using gin(words);
create index if not exists doc_literals on catalogue using gin(plain gin_trgm_ops);
`;
export async function library(action, b, person, query, check, allowedSpaces = null) {
  if (action === "page") {
    const [d] = await query(
      "select id,space,folder,rev,meta||jsonb_build_object('md',body) v from pages join catalogue using(id) join rights using(space) where person=$1 and id=$2 and not trash",
      person,
      b.id,
    );
    check(d, "Документ недоступен", 403);
    return d;
  }
  if (action === "drafts" || action === "resume") {
    const rows = await query(
      "select key, d.space, updated," +
        (action === "drafts"
          ? "data->>'title' title,data->>'agentName' agent,coalesce((data->>'draftRev')::int,0) as \"draftRev\""
          : "data") +
        " from drafts d join rights using(person,space) where person=$1 and role<>'reader' and ($2::uuid is null or key=$2) and (page is null or exists(select 1 from pages p where p.id=d.page and p.space=d.space and not trash)) order by updated desc",
      person,
      action === "drafts" ? null : b.key,
    );
    if (action === "drafts") return rows;
    check(rows.length);
    return rows[0].data;
  }
  const term = String(b.q || "").trim();
  check(term.length <= 250, "Слишком длинный запрос", 400);
  const literal = /^".*"$/.test(term) || /[^\p{L}\p{N}\s]/u.test(term);
  const text = term.replace(/^"(.*)"$/, "$1");
  const filter = text
    ? " and (plain like $3" + (literal ? "" : " or words @@ q") + ")"
    : " and $3::text is not null";
  const rows = await query(
    `with hits as materialized (
select id,space,folder,meta,rev, q, count(*) over() total
from pages join catalogue using(id) join rights using(space)
cross join plainto_tsquery('russian',replace(lower($2),'ё','е')) q
where person=$1 and not trash
and ($4::int is null or space=$4)
and ($13::int[] is null or space=any($13))
and ($5='' or folder=$5 or starts_with(folder,$5||'/'))
and ($6='' or meta->'tags' ? $6)
and ($7='' or meta->>'author'=$7)
and ($8::timestamptz is null or (meta->>'date')::timestamptz >= $8)
and ($9::timestamptz is null or (meta->>'date')::timestamptz < $9)
${filter}
order by (lower(meta->>'title') like $3) desc,(to_tsvector('russian',left(meta->>'title',4000)) @@ q) desc,meta->>'date' desc,id limit $10 offset $11)
select h.*,case when $12 then null else c.body end body from hits h join catalogue c using(id)
order by (lower(h.meta->>'title') like $3) desc,(to_tsvector('russian',left(h.meta->>'title',4000)) @@ h.q) desc,h.meta->>'date' desc,id`,
    person,
    text,
    "%" + text.toLowerCase().replace(/[\\%_]/g, "\\$&") + "%",
    b.space || null,
    b.folder || "",
    b.tag || "",
    String(b.author || ""),
    b.from || null,
    b.until || null,
    b.ids ? 100000 : 50,
    Math.max(0, parseInt(b.offset) || 0),
    !!b.ids,
    allowedSpaces,
  );
  if (b.ids) return rows.map((r) => r.id);
  return {
    total: Number(rows[0]?.total || 0),
    hits: rows.map(({ id, space, folder, meta: v, body, q }) => {
      let pos = text ? body.toLowerCase().indexOf(text.toLowerCase()) : -1,
        length = text.length;
      if (pos < 0 && !literal && text) {
        for (const [, stem] of q.matchAll(/'([^']+)'/g)) {
          const i = body.toLowerCase().replaceAll("ё", "е").indexOf(stem);
          if (i >= 0) {
            pos = i;
            length = stem.length;
            break;
          }
        }
      }
      const section =
        pos < 0
          ? ""
          : [...body.slice(0, pos + length).matchAll(/^#{1,6}\s+(.+)$/gm)].at(
              -1,
            )?.[1] || "";
      return {
        id,
        space,
        folder,
        v,
        section,
        before: pos < 0 ? "" : body.slice(Math.max(0, pos - 46), pos),
        match: pos < 0 ? "" : body.slice(pos, pos + length),
        after: pos < 0 ? "" : body.slice(pos + length, pos + length + 82),
      };
    }),
  };
}
