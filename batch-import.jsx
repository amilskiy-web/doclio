/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { features } from "./edition/client";
import "./batch-import.css";

export const uploadHint =
  ui("Можно выбрать несколько файлов с Ctrl или Shift. Поддерживаются MD, CSV, XLSX, DOC и DOCX.");
export async function readDocument(file, space, api) {
  if (file.size > 8000000) throw Error(ui("Размер файла превышает 8 МБ"));
  const format = file.name.split(".").pop().toLowerCase();
  if (!["md", "xlsx", "csv", "doc", "docx"].includes(format))
    throw Error(ui("Поддерживаются MD, XLSX, CSV, DOC и DOCX"));
  let md,
    hasMerges = false,
    warnings = [];
  if (format === "md") md = await file.text();
  else {
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(",")[1]);
      r.onerror = () => reject(Error(ui("Не удалось прочитать файл")));
      r.readAsDataURL(file);
    });
    ({
      md,
      hasMerges,
      warnings = [],
    } = await api("convert", { space, data, ext: format }));
  }
  if (new Blob([md]).size > 2500000) throw Error(ui("Слишком большой документ"));
  const title =
    md.match(/^# (.+)$/m)?.[1]?.trim() ||
    file.name.replace(/\.[^.]*$/, "").trim() ||
    ui("Без названия");
  return {
    title,
    md,
    note: (ui("Импорт") + " ") + file.name,
    source: format === "md" ? md : undefined,
    format,
    hasMerges,
    warnings,
  };
}

function uniqueTitle(name, used) {
  let title = name,
    n = 1;
  while (used.has(title.toLowerCase())) {
    const suffix = n === 1 ? (" " + ui("(копия)")) : (" " + ui("(копия") + " ") + n + ")";
    title = name.slice(0, 1000 - suffix.length).toWellFormed() + suffix;
    n++;
  }
  return title;
}

export function BatchImport({ batch, space, api, load, begin, close, go }) {
  const { files, folder, titles } = batch;
  const [rows, setRows] = useState(() =>
    files.map((file, i) => ({ i, name: file.name, status: ui("В очереди") })),
  );
  const [running, run] = useState(true),
    [progress, setProgress] = useState(0),
    [total, setTotal] = useState(files.length),
    [problem, warn] = useState("");
  const stop = useRef(false),
    gone = useRef(false);
  const drafts = rows.filter((x) => x.key && !x.done),
    chosen = drafts.filter((x) => x.selected);
  const errors = rows.filter((x) => x.error).length;
  const patch = (i, values) =>
    setRows((list) => list.map((x) => (x.i === i ? { ...x, ...values } : x)));
  useEffect(() => {
    gone.current = false;
    async function prepare() {
      const used = new Set(titles.map((x) => x.trim().toLowerCase()));
      for (const [i, file] of files.entries()) {
        if (stop.current || gone.current) break;
        patch(i, { status: ui("Загрузка…") });
        try {
          const doc = await readDocument(file, space.id, api);
          if (gone.current) return;
          if (!doc.md.trim()) throw Error(ui("Файл пуст"));
          if (doc.title.length > 1000)
            throw Error(ui("Название длиннее 1000 символов"));
          const title = uniqueTitle(doc.title, used);
          const key = crypto.randomUUID();
          const { draftRev } = await api("draft", {
            ...doc,
            title,
            space: space.id,
            folder,
            rev: 0,
            draftId: key,
            draftRev: 0,
          });
          used.add(title.toLowerCase());
          const warnings = [
            ...(doc.hasMerges
              ? [
                  ui("Объединённые ячейки преобразованы. Проверьте заголовки и суммы."),
                ]
              : []),
            ...doc.warnings,
          ];
          patch(i, {
            key,
            draftRev,
            title,
            warnings,
            selected: !warnings.length,
            status: ui("Черновик"),
          });
        } catch (e) {
          patch(i, { error: e.message, status: ui("Не загружен") });
        }
        setProgress(i + 1);
      }
      if (stop.current)
        setRows((list) =>
          list.map((x) =>
            x.status === ui("В очереди") ? { ...x, status: ui("Пропущен") } : x,
          ),
        );
      run(false);
    }
    prepare();
    return () => {
      gone.current = true;
      stop.current = true;
    };
  }, []);
  async function resume(row) {
    const doc = await api("resume", { key: row.key });
    if (doc.draftRev !== row.draftRev)
      throw Error(ui("Черновик изменился. Откройте его в разделе «Черновики»."));
    return doc;
  }
  async function publish() {
    const action = features.publishAction(space, false);
    run(true);
    stop.current = false;
    setTotal(chosen.length);
    setProgress(0);
    warn("");
    let n = 0;
    for (const row of chosen) {
      if (stop.current || gone.current) break;
      patch(row.i, { status: ui("Отправка…"), error: "" });
      try {
        const doc = await resume(row);
        if (gone.current) return;
        const result = await api(action, doc);
        patch(row.i, {
          done: true,
          selected: false,
          id: result.id,
          status: result.submitted ? ui("На согласовании") : ui("Опубликован"),
        });
      } catch (e) {
        patch(row.i, { error: e.message, status: ui("Черновик"), selected: false });
      }
      setProgress(++n);
    }
    try {
      await load();
    } catch {
      warn(ui("Обновите страницу, чтобы увидеть изменения."));
    }
    run(false);
  }
  const allowed = space && space.role !== "reader";
  return (
    <div className="batchImport">
      <strong>
        {space?.title}
        {folder && " / " + folder}
      </strong>
      <p>{ui("Файлы сохраняются в личных черновиках. При совпадении названий создаются копии. Проверьте преобразованные таблицы перед публикацией.")} </p>
      <div className="batchSummary" role="status">
        {running
          ? (ui("Обработано") + " ") + progress + (" " + ui("из") + " ") + total
          : (ui("Файлов") + " ") +
            files.length +
            (" " + ui("· Черновиков") + " ") +
            drafts.length +
            (" " + ui("· Отправлено") + " ") +
            rows.filter((x) => x.done).length +
            (" " + ui("· Ошибок") + " ") +
            errors}
      </div>
      {running && <progress value={progress} max={total} />}
      <div className="batchRows">
        {rows.map((row) => {
          const Icon = row.error
            ? AlertCircle
            : row.done
              ? CheckCircle2
              : /\.(xlsx|csv)$/i.test(row.name)
                ? FileSpreadsheet
                : FileText;
          return (
            <div
              className="batchRow"
              key={row.i}
              data-state={row.error ? "error" : row.done ? "done" : "idle"}
            >
              <input
                type="checkbox"
                aria-label={row.name}
                checked={!!row.selected}
                disabled={running || !row.key || row.done}
                onChange={(e) => patch(row.i, { selected: e.target.checked })}
              />
              <Icon size={18} />
              <div>
                <strong>{row.name}</strong>
                {row.title && <small>{row.title}</small>}
                {row.error && <small role="alert">{row.error}</small>}
                {!!row.warnings?.length && (
                  <details>
                    <summary>{ui("Предупреждения ·")} {row.warnings.length}</summary>
                    {row.warnings.map((text, i) => (
                      <small key={i}>{text}</small>
                    ))}
                  </details>
                )}
              </div>
              {row.key && !running && (!row.done || row.id) ? (
                <button
                  onClick={async () => {
                    if (row.id) return go(row.id);
                    try {
                      begin({ ...(await resume(row)), resume: true });
                    } catch (e) {
                      patch(row.i, { error: e.message, selected: false });
                    }
                  }}
                  title={row.id ? ui("Открыть документ") : ui("Открыть черновик")}
                >
                  {row.status}
                </button>
              ) : (
                <small>{row.status}</small>
              )}
            </div>
          );
        })}
      </div>
      {problem && <p role="alert">{problem}</p>}
      <div className="batchFooter">
        {running ? (
          <button
            onClick={() => {
              stop.current = true;
              warn(ui("Остановимся после текущего файла."));
            }}
          >{ui("Остановить")} </button>
        ) : (
          <>
            {!!drafts.length && (
              <button
                onClick={() =>
                  setRows((list) =>
                    list.map((x) =>
                      x.key && !x.done
                        ? { ...x, selected: chosen.length !== drafts.length }
                        : x,
                    ),
                  )
                }
              >
                {chosen.length === drafts.length
                  ? ui("Снять выбор")
                  : ui("Выбрать все")}
              </button>
            )}
            <button onClick={close}>{ui("Готово")}</button>
            {!!drafts.length && allowed && (
              <button
                className="primary"
                disabled={!chosen.length}
                onClick={publish}
              >
                {features.publishLabel(space)} · {chosen.length}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
