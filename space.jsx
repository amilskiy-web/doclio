/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import { FolderPlus, Pencil } from "lucide-react";
import { uploadHint } from "./batch-import";
import React, { useState, useEffect } from "react";
import {
  House,
  ChevronRight,
  Search,
  Star,
  Folder,
  Settings2,
  FileText,
  Upload,
  X,
  ArrowDownWideNarrow,
  ArrowUpAZ,
  Sun,
  Moon,
  Link2,
} from "lucide-react";
import { FileMark } from "./dashboard";
import { Badge, num } from "./workspace";

function subscribeTheme(refresh) {
  window.addEventListener("doclio-theme", refresh);
  return () => window.removeEventListener("doclio-theme", refresh);
}
export function ThemeButton({ choices = false }) {
  const dark = React.useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.theme === "dark",
  );
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("doclio.theme", theme);
    window.dispatchEvent(new Event("doclio-theme"));
  }
  if (choices)
    return (
      <div className="prefChoices">
        <button aria-pressed={!dark} onClick={() => apply("light")}>
          <Sun size={15} />{ui("Светлая")} </button>
        <button aria-pressed={dark} onClick={() => apply("dark")}>
          <Moon size={15} />{ui("Тёмная")} </button>
      </div>
    );
  const title = dark ? ui("Светлая тема") : ui("Тёмная тема");
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className="switchTheme"
      onClick={() => apply(dark ? "light" : "dark")}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
const count = (n) =>
  n +
  " " +
  (n % 100 >= 11 && n % 100 <= 14
    ? ui("документов")
    : n % 10 === 1
      ? ui("документ")
      : [2, 3, 4].includes(n % 10)
        ? ui("документа")
        : ui("документов"));
export function SpacePage({
  space,
  folder,
  api,
  paths,
  manageFolder,
  alive,
  home,
  enter,
  go,
  settings,
  admin,
  stars,
  favorite,
  upload,
  notice,
  drop,
}) {
  const [query, search] = useState(""),
    [az, sort] = useState(false);
  const term = query.trim().toLowerCase();
  const all = alive.filter((d) => d.space === space.id);
  const folders = paths.filter(
    (path) => path.split("/").slice(0, -1).join("/") === folder,
  );
  const [matches, results] = useState(null),
    [problem, fail] = useState("");
  useEffect(() => {
    let stop = false;
    results(null);
    fail("");
    if (!term) return;
    const timer = setTimeout(
      () =>
        api("search", { space: space.id, folder, q: term, ids: true })
          .then((ids) => {
            if (!stop) results(new Set(ids));
          })
          .catch((e) => {
            if (!stop) fail(e.message);
          }),
      130,
    );
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [term, space, folder]);
  const docs = all
    .filter(
      (d) =>
        (!folder || folder === d.folder || d.folder.startsWith(folder + "/")) &&
        (!term || matches?.has(d.id)),
    )
    .sort((a, b) =>
      az
        ? a.v.title.localeCompare(b.v.title, "ru", { numeric: true })
        : b.v.date.localeCompare(a.v.date),
    );
  return (
    <section className="inside" {...drop(space, folder)}>
      <nav aria-label={ui("Путь")} className="trail">
        <button onClick={() => home(0)}>
          <House />{ui("Главная")} </button>
        <ChevronRight />
        {folder ? (
          <>
            <button onClick={() => enter(space.id)}>{space.title}</button>
            <ChevronRight />
            {folder.split("/").map((part, i, all) =>
              i === all.length - 1 ? (
                <strong key={i}>{part}</strong>
              ) : (
                <React.Fragment key={i}>
                  <button
                    onClick={() =>
                      enter(space.id, all.slice(0, i + 1).join("/"))
                    }
                  >
                    {part}
                  </button>
                  <ChevronRight />
                </React.Fragment>
              ),
            )}
          </>
        ) : (
          <strong>{space.title}</strong>
        )}
      </nav>
      <div className="spaceHeading">
        {!folder && <Badge n={num(space)} />}
        <div>
          <h1>{folder.split("/").at(-1) || space.title}</h1>
          <small>
            {count(folder ? docsForFolder(folder) : all.length)} ·{" "}
            {space.role !== "reader"
              ? space.role === "owner"
                ? ui("Владелец")
                : ui("Доступно редактирование")
              : ui("Только чтение")}
          </small>
        </div>
        <span />
        <button
          aria-label={ui("Скопировать ссылку")}
          title={ui("Скопировать ссылку")}
          onClick={async () => {
            await navigator.clipboard.writeText(location.href);
            notice(ui("Ссылка скопирована"));
          }}
        >
          <Link2 />
        </button>
        {space.role === "owner" && (
          <button
            className="outline"
            title={ui("Настройки пространства")}
            onClick={() => settings(space)}
          >
            <Settings2 />
            <span>{ui("Настройки")}</span>
          </button>
        )}
      </div>
      {space.role !== "reader" && (
        <div className="line folderActions">
          <button className="outline" onClick={() => manageFolder("create")}>
            <FolderPlus />{ui("Новая папка")} </button>
          {folder && (
            <button onClick={() => manageFolder("edit")}>
              <Pencil />{ui("Изменить папку")} </button>
          )}
        </div>
      )}
      {folders.length > 0 && (
        <>
          <h2>{ui("Папки")}</h2>
          <div className="folderCards">
            {folders.map((f) => (
              <button
                key={f}
                {...drop(space, f)}
                onClick={() => enter(space.id, f)}
              >
                <Folder />
                <span>
                  {f.split("/").at(-1)}
                  <small>{count(docsForFolder(f))}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      )}
      <div className="spaceBar">
        <h2>{folder ? ui("Документы") : ui("Все документы")}</h2>
        <label>
          <Search />
          <input
            aria-label={ui("Поиск внутри")}
            placeholder={folder ? ui("Поиск в папке") : ui("Поиск в пространстве")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button aria-label={ui("Очистить")} onClick={() => search("")}>
              <X />
            </button>
          )}
        </label>
        <button
          className="orderBy"
          onClick={() => sort(!az)}
          title={ui("Изменить сортировку")}
        >
          {az ? <ArrowUpAZ /> : <ArrowDownWideNarrow />}
          <span>{az ? ui("По названию") : ui("По изменению")}</span>
        </button>
      </div>
      <div className="library">
        {term && !matches ? (
          <p>{problem || ui("Идёт поиск…")}</p>
        ) : docs.length ? (
          <>
            <div className="record labels">
              <span>{ui("Название")}</span>
              <span>{ui("Папка")}</span>
              <span>{ui("Изменил")}</span>
              <span>{ui("Обновлено")}</span>
            </div>
            {docs.map((d) => (
              <div
                className="record"
                key={d.id}
                draggable={space.role !== "reader"}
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
                  <span>{d.v.title}</span>
                </button>
                {d.folder && d.folder !== folder ? (
                  <button
                    className="location"
                    onClick={() => enter(space.id, d.folder)}
                  >
                    <Folder />
                    <span>{d.folder}</span>
                  </button>
                ) : (
                  <span className="dirLabel">{d.folder || "—"}</span>
                )}
                <span className="author">
                  <i>{d.v.by[0]}</i>
                  <span>{d.v.by}</span>
                </span>
                <time>
                  {new Date(d.v.date).toLocaleString(locale, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </time>
                <button
                  className={"bookmark " + (stars.includes(d.id) ? "gold" : "")}
                  title={
                    stars.includes(d.id)
                      ? ui("Убрать из избранного")
                      : ui("В избранное")
                  }
                  onClick={() => favorite(d.id)}
                >
                  <Star />
                </button>
              </div>
            ))}
          </>
        ) : (
          <div className="nothing">
            <FileText />
            <p>
              {term
                ? ui("Нет совпадений")
                : folder
                  ? ui("В папке пока нет документов")
                  : ui("В пространстве пока нет документов")}
            </p>
            {term ? (
              <button onClick={() => search("")}>{ui("Очистить поиск")}</button>
            ) : (
              space.role !== "reader" && (
                <button title={uploadHint} onClick={() => upload(space)}>
                  <Upload />{ui("Загрузить файлы")} </button>
              )
            )}
          </div>
        )}
      </div>
    </section>
  );
  function docsForFolder(name) {
    return all.filter(
      (d) => d.folder === name || d.folder.startsWith(name + "/"),
    ).length;
  }
}
