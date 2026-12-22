/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { diffLines } from "diff";
import { FileMark } from "./dashboard";
import { Article } from "./editor";
import {
  Search,
  SlidersHorizontal,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  CornerDownLeft,
} from "lucide-react";
import "./review.css";
const date = (value) =>
  new Date(value).toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
const day = (str, delta = 0) => {
  if (!str) return null;
  const d = new Date(str + "T00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString();
};
export function Finder({ api, alive, spaces, q, search, go, folders }) {
  const [active, set] = useState(0),
    [options, filter] = useState({}),
    [shown, show] = useState(false),
    [results, put] = useState(null),
    [offset, page] = useState(0),
    [error, fail] = useState("");
  const enter = useRef(false);
  const key = JSON.stringify({ q, ...options, offset });
  const hits = results?.key === key ? results.hits : [];
  function visit(d) {
    if (d) go(d.id, d.section);
  }
  useEffect(() => {
    let stop = false;
    fail("");
    put(null);
    set(0);
    const timer = setTimeout(async () => {
      try {
        const res = await api("search", {
          q,
          ...options,
          offset,
          from: day(options.from),
          until: day(options.until, 1),
        });
        if (stop) return;
        put({ ...res, key });
        if (enter.current) visit(res.hits[0]);
        enter.current = false;
      } catch (e) {
        if (!stop) {
          fail(e.message);
          enter.current = false;
        }
      }
    }, 130);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [key, spaces]);
  useEffect(() => {
    document
      .querySelector(".finder .highlight")
      ?.scrollIntoView({ block: "nearest" });
  }, [active, results]);
  function change(name, value) {
    enter.current = false;
    page(0);
    filter({
      ...options,
      [name]: value,
      ...(name === "space" ? { folder: "" } : {}),
    });
  }
  function select(label, name, pairs) {
    return (
      <select
        aria-label={label}
        value={options[name] || ""}
        onChange={(e) => change(name, e.target.value)}
      >
        <option value="">{label}</option>
        {pairs.map(([val, text]) => (
          <option value={val} key={val}>
            {text}
          </option>
        ))}
      </select>
    );
  }
  const distinct = (a) => [...new Set(a)].sort().map((x) => [x, x]);
  return (
    <div className="finder">
      <label>
        <Search />
        <input
          autoFocus
          maxLength={250}
          placeholder={ui("Название, текст или значение ячейки")}
          value={q}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (!results) enter.current = true;
              else visit(hits[active]);
            }
            if (["ArrowDown", "ArrowUp"].includes(e.key) && hits.length) {
              e.preventDefault();
              set(
                (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) %
                  hits.length,
              );
            }
          }}
          onChange={(e) => {
            enter.current = false;
            search(e.target.value);
            page(0);
          }}
        />
        <button
          title={ui("Фильтры поиска")}
          aria-expanded={shown}
          onClick={() => show(!shown)}
        >
          <SlidersHorizontal />{ui("Фильтры")} {Object.values(options).filter(Boolean).length || ""}
        </button>
      </label>
      {shown && (
        <div className="criteria">
          {select(
            ui("Все пространства"),
            "space",
            spaces.map((s) => [s.id, s.title]),
          )}
          {select(
            ui("Все папки"),
            "folder",
            distinct(
              folders
                .filter((f) => !options.space || f.space === +options.space)
                .map((f) => f.path),
            ),
          )}
          {select(
            ui("Все теги"),
            "tag",
            distinct(alive.flatMap((d) => d.v.tags || [])),
          )}
          {select(ui("Все редакторы"), "author", [
            ...new Map(alive.map((d) => [d.v.author, d.v.by])),
          ])}
          {[
            ["from", ui("С")],
            ["until", ui("По")],
          ].map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                type="date"
                aria-label={label}
                value={options[name] || ""}
                onChange={(e) => change(name, e.target.value)}
              />
            </label>
          ))}
          <button
            onClick={() => {
              filter({});
              page(0);
            }}
          >{ui("Сбросить")} </button>
        </div>
      )}
      <small>
        {error ||
          (!results
            ? ui("Идёт поиск…")
            : (q ? ui("Найдено") : ui("Последние изменения")) +
              " · " +
              results.total)}{" "}{ui("· В кавычках ищем точную фразу")} </small>
      <div className="results">
        {hits.map((d, i) => (
          <button
            key={d.id}
            className={"hit " + (i === active ? "highlight" : "")}
            onClick={() => visit(d)}
          >
            <FileMark d={d} />
            <span>
              <b>
                <Marked title={d.v.title} q={q} />
              </b>
              <small>
                {[
                  spaces.find((s) => s.id === d.space)?.title,
                  d.folder,
                  d.section,
                ]
                  .filter(Boolean)
                  .join(" / ")}{" "}
                · {date(d.v.date)} · {d.v.by}
              </small>
              {d.match && (
                <small>
                  {d.before}
                  <mark>{d.match}</mark>
                  {d.after}
                </small>
              )}
              {!!d.v.tags?.length && <small>{d.v.tags.join(" · ")}</small>}
            </span>
            <ChevronRight />
          </button>
        ))}
        {results && !hits.length && (
          <p>{ui("Документов не найдено. Попробуйте изменить запрос или фильтры.")}</p>
        )}
      </div>
      <small className="line">
        <ArrowUp />
        <ArrowDown /> {ui("Выбор")} <CornerDownLeft /> {ui("Открыть")} <span />
        {offset > 0 && <button onClick={() => page(offset - 50)}>{ui("Назад")}</button>}
        {offset + 50 < results?.total && (
          <button onClick={() => page(offset + 50)}>{ui("Далее")}</button>
        )}
      </small>
    </div>
  );
}
function Marked({ title, q }) {
  const term = q.trim().replace(/^"(.*)"$/, "$1"),
    i = title.toLowerCase().indexOf(term.toLowerCase());
  return !term || i < 0 ? (
    title
  ) : (
    <>
      {title.slice(0, i)}
      <mark>{title.slice(i, i + term.length)}</mark>
      {title.slice(i + term.length)}
    </>
  );
}
function summary(v) {
  const files = [...v.md.matchAll(/\[([^\]]*)\]\((\/api\/file\/[^)]+)\)/g)].map(
    (m) => m[1] + " " + m[2],
  );
  return [
    v.title,
    (ui("Теги ·") + " ") + ((Array.isArray(v.tags) ? v.tags.join(", ") : v.tags) || "—"),
    ...files.map((f) => (ui("Вложение ·") + " ") + f),
    "",
    v.md,
  ].join("\n");
}
export function Changes({ left, right }) {
  const parts = useMemo(() => {
    const a = summary(left),
      b = summary(right);
    return (
      diffLines(a, b, { timeout: 250, maxEditLength: 4000 }) || [
        { removed: true, value: a },
        { added: true, value: b },
      ]
    );
  }, [left, right]);
  return (
    <pre className="changes">
      {parts.map((p, i) => (
        <div key={i} className={p.added ? "added" : p.removed ? "removed" : ""}>
          {p.added ? "+ " : p.removed ? "− " : "  "}
          {p.value}
        </div>
      ))}
    </pre>
  );
}
export function Review({ versions, a, b, A, B, doc, download, save, busy }) {
  const [preview, toggle] = useState(false);
  return (
    <div className="review">
      <div className="pair">
        {[a, b].map((n, i) => (
          <label key={i}>
            {i ? ui("Сравнить с") : ui("Версия для восстановления")}
            <select
              aria-label={i ? ui("Сравнить с") : ui("Версия для восстановления")}
              value={n}
              onChange={(e) => (i ? B : A)(+e.target.value)}
            >
              {versions
                .map((v, j) => (
                  <option key={j} value={j}>
                    v{j + 1} · {v.by} · {date(v.date)}{" "}
                    {v.agentName && (" " + ui("· Подготовил агент") + " ") + v.agentName}
                    {v.note && v.note !== (ui("Агент") + " ") + v.agentName && " · " + v.note}
                  </option>
                ))
                .reverse()}
            </select>
          </label>
        ))}
      </div>
      <div className="line">
        <button aria-pressed={!preview} onClick={() => toggle(false)}>{ui("Изменения")} </button>
        <button aria-pressed={preview} onClick={() => toggle(true)}>{ui("Просмотр v")}{a + 1}
        </button>
      </div>
      {preview ? (
        <div className="oldPage">
          <h2>{versions[a].title}</h2>
          <small>{versions[a].tags?.join(" · ")}</small>
          <Article key={a} page={versions[a]} />
        </div>
      ) : (
        <Changes left={versions[a]} right={versions[b]} />
      )}
      <div className="line">
        <button onClick={() => download(versions[a])}>{ui("Скачать v")}{a + 1}</button>
        {versions[a].source && (
          <button onClick={() => download(versions[a], true)}>{ui("Оригинал")}</button>
        )}
        <span />
        <button
          className="primary"
          disabled={busy || a === doc.rev - 1}
          onClick={() =>
            confirm(ui("Опубликовать выбранную версию заново?")) &&
            save({
              ...doc,
              ...versions[a],
              rev: versions.length,
              restore: true,
              note: (ui("Восстановлена версия") + " ") + (a + 1),
            })
          }
        >{ui("Восстановить v")}{a + 1}
        </button>
      </div>
    </div>
  );
}
export function Merge({ mine, current, apply }) {
  const [merged, change] = useState({
    ...current.v,
    tags: current.v.tags?.join(", ") || "",
  });
  return (
    <div className="review">
      <small>{ui("Слева опубликованная версия v")}{current.rev} · {current.v.by} ·{" "}
        {date(current.v.date)}{ui(". Скопируйте нужные фрагменты из своей правки в итоговую редакцию.")} </small>
      <div className="pair">
        {[current.v, mine].map((v, i) => (
          <label key={i}>
            {i ? ui("Моя правка") : ui("На сервере")}
            <textarea readOnly rows={6} value={summary(v)} />
          </label>
        ))}
      </div>
      <details>
        <summary>{ui("Показать различия")}</summary>
        <Changes left={current.v} right={mine} />
      </details>
      <b>{ui("Итоговая редакция")}</b>
      <div className="pair">
        {["title", "tags"].map((k) => (
          <input
            key={k}
            aria-label={k === "title" ? ui("Название") : ui("Теги")}
            value={merged[k]}
            onChange={(e) => change({ ...merged, [k]: e.target.value })}
          />
        ))}
      </div>
      <textarea
        rows={9}
        value={merged.md}
        onChange={(e) => change({ ...merged, md: e.target.value })}
      />
      <button
        className="primary"
        onClick={() =>
          apply({
            ...mine,
            ...merged,
            folder: current.folder,
            baseFolder: current.folder,
            rev: current.rev,
          })
        }
      >{ui("Продолжить в редакторе")} </button>
    </div>
  );
}
