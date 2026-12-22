/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { english, ui, locale } from "./locale.mjs";
import React, { useState, useEffect } from "react";
import {
  Upload,
  Settings2,
  Plus,
  Star,
  FileText,
  Table2,
  Clock3,
  ArrowDownWideNarrow,
  ArrowUpAZ,
  LayoutGrid,
  ChevronRight,
  Search,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Badge, num } from "./workspace";
const countLabel = (n) => english ? `${n} document${n === 1 ? "" : "s"}` :
  n +
  " " +
  (n % 100 >= 11 && n % 100 <= 14
    ? ui("документов")
    : n % 10 === 1
      ? ui("документ")
      : [2, 3, 4].includes(n % 10)
        ? ui("документа")
        : ui("документов"));
function stamp(value) {
  const d = new Date(value),
    today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return d.toDateString() === today.toDateString()
    ? (ui("Сегодня,") + " ") + time
    : d.toDateString() === yesterday.toDateString()
      ? (ui("Вчера,") + " ") + time
      : d.toLocaleDateString(locale, {
          day: "numeric",
          month: "short",
          year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
        });
}
export function FileMark({ d }) {
  const tab = d.v.tabular;
  return (
    <i className={"fileMark " + (tab ? "tabular" : "")}>
      {tab ? <Table2 /> : <FileText />}
    </i>
  );
}
export function Dashboard({
  spaces,
  alive,
  stars,
  go,
  settings,
  drop,
  upload,
  create,
  recent,
  enter,
  admin,
  favorite,
  tab,
  setTab,
}) {
  const [az, sort] = useState(false);

  const [query, filter] = useState("");
  const matches = (text) =>
    text.toLowerCase().includes(query.trim().toLowerCase());
  const visible = spaces.filter((s) => matches(s.title));
  const ids = [null, recent, stars][tab];
  const docs = alive.filter(
    (d) =>
      !ids ||
      (ids.includes(d.id) &&
        matches(
          [
            d.v.title,
            d.folder,
            spaces.find((s) => s.id === d.space)?.title,
          ].join(" "),
        )),
  );
  docs.sort((a, b) =>
    az
      ? a.v.title.localeCompare(b.v.title, "ru", { numeric: true })
      : tab === 1
        ? recent.indexOf(a.id) - recent.indexOf(b.id)
        : b.v.date.localeCompare(a.v.date),
  );
  return (
    <div className={"home" + (tab ? " collection" : "")}>
      <div className="headline">
        <h1>{[ui("База знаний"), ui("Недавние"), ui("Избранное"), ui("Пространства")][tab]}</h1>
        <small>{tab === 3 ? visible.length : countLabel(docs.length)}</small>
      </div>
      {(tab === 0 || tab === 3) && (
        <>
          {" "}
          <div className="sectionTitle">
            {tab === 0 ? (
              <h2>{ui("Пространства")}</h2>
            ) : (
              <CollectionSearch query={query} filter={filter} spaces />
            )}
            {admin && (
              <button onClick={create}>
                <Plus />{ui("Новое пространство")} </button>
            )}
          </div>
          <div className="shelves">
            {visible.map((s) => (
              <section
                className={"tile theme" + (spaces.indexOf(s) % 5)}
                key={s.id}
                {...drop(s)}
              >
                <div className="line">
                  <Badge n={num(s)} />
                  <span />
                  {s.role !== "reader" && (
                    <button
                      title={(ui("Загрузить в") + " ") + s.title}
                      onClick={() => upload(s)}
                    >
                      <Upload />
                    </button>
                  )}
                  {s.role === "owner" && (
                    <button
                      title={(ui("Настройки") + " ") + s.title}
                      onClick={() => settings(s)}
                    >
                      <Settings2 />
                    </button>
                  )}
                </div>
                <button
                  className="spaceName"

                  title={s.title}
                  onClick={() => enter(s.id)}
                >
                  <strong>{s.title}</strong>
                  <small>
                    {countLabel(alive.filter((d) => d.space === s.id).length)}
                  </small>
                </button>
              </section>
            ))}
          </div>
          {!visible.length && (
            <p className="muted">
              {query
                ? ui("Пространства не найдены.")
                : ui("Пока нет доступных пространств.")}
            </p>
          )}
        </>
      )}
      {tab !== 3 && (
        <>
          <div className={"sectionTitle" + (!tab ? " lower" : "")}>
            {tab ? (
              <CollectionSearch query={query} filter={filter} />
            ) : (
              <h2>{ui("Документы")}</h2>
            )}
            <span />
            <button
              className="sortDocs"
              onClick={() => sort(!az)}
              title={ui("Изменить сортировку")}
            >
              {az ? <ArrowUpAZ /> : <ArrowDownWideNarrow />}
              {az ? ui("По названию") : tab === 1 ? ui("По открытию") : ui("По изменению")}
            </button>
          </div>
          <div className="library">
            {!tab && (
              <div className="tabs">
                {[
                  [LayoutGrid, ui("Все")],
                  [Clock3, ui("Недавно открытые")],
                  [Star, ui("Избранное")],
                ].map(([I, t], i) => (
                  <button
                    key={i}
                    aria-pressed={tab === i}
                    onClick={() => {
                      setTab(i);
                      sort(false);
                    }}
                  >
                    <I />
                    {t}
                  </button>
                ))}
              </div>
            )}
            {docs.length ? (
              <>
                <div className="record labels">
                  <span>{ui("Название")}</span>
                  <span>{ui("Пространство")}</span>
                  <span>{ui("Изменил")}</span>
                  <span>{ui("Обновлено")}</span>
                </div>
                {docs.map((d) => {
                  const s = spaces.find((x) => x.id === d.space),
                    saved = stars.includes(d.id);
                  return (
                    <div
                      className="record"
                      key={d.id}
                      draggable={admin}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("application/doclio", d.id)
                      }
                    >
                      <button
                        className="entry"
                        onClick={() => go(d.id)}
                        title={d.v.title}
                      >
                        <FileMark d={d} />
                        <span>
                          {d.v.title}
                          {d.folder && <small>{d.folder}</small>}
                        </span>
                      </button>
                      <button className="location" onClick={() => enter(s.id)}>
                        <Badge n={num(s)} />
                        <span>{s.title}</span>
                      </button>
                      <span className="author">
                        <i>{d.v.by[0]}</i>
                        <span>{d.v.by}</span>
                      </span>
                      <time title={new Date(d.v.date).toLocaleString(locale)}>
                        {stamp(d.v.date)}
                      </time>
                      <button
                        className={"bookmark " + (saved ? "gold" : "")}
                        aria-pressed={saved}
                        title={saved ? ui("Убрать из избранного") : ui("В избранное")}
                        onClick={() => favorite(d.id)}
                      >
                        <Star />
                      </button>
                    </div>
                  );
                })}
              </>
            ) : (
              <div className="nothing">
                {tab === 2 ? <Star /> : tab === 1 ? <Clock3 /> : <FileText />}
                <p>
                  {query
                    ? ui("Документы не найдены.")
                    : tab === 2
                      ? ui("Здесь появятся документы, отмеченные звёздочкой.")
                      : tab === 1
                        ? ui("Здесь появятся недавно открытые документы.")
                        : ui("В этом пространстве пока нет документов.")}
                </p>
                {query ? (
                  <button onClick={() => filter("")}>{ui("Сбросить поиск")}</button>
                ) : tab !== 0 ? (
                  <button onClick={() => setTab(0)}>{ui("Все документы")}</button>
                ) : null}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
function CollectionSearch({ query, filter, spaces }) {
  const label = spaces
    ? ui("Найти пространство")
    : ui("Найти по названию, папке или пространству");
  return (
    <label className="collectionSearch">
      <Search size={16} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
    </label>
  );
}
