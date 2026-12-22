/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale, english } from "./locale.mjs";
import React, { useState, useEffect, useRef } from "react";
import {
  Database,
  Archive,
  FolderCheck,
  ShieldCheck,
  Play,
  Clock3,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";
import "./maintenance.css";
const fmt = (n) => {
  if (n == null) return "—";
  let i = 0;
  while (n >= 1024 && i < 4) {
    n /= 1024;
    i++;
  }
  return (
    n.toLocaleString(locale, { maximumFractionDigits: 1 }) +
    " " +
    [ui("Б"), ui("КБ"), ui("МБ"), ui("ГБ"), ui("ТБ")][i]
  );
};
const date = (value) =>
  new Date(value).toLocaleString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function Maintenance({ api, refresh }) {
  const [data, set] = useState(),
    [form, edit] = useState(),
    [history, toggle] = useState(false),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [error, warn] = useState(""),
    [revision, version] = useState(),
    [free, space] = useState();
  const last = useRef();
  async function load(reset = false) {
    const d = await api("backupStatus");
    set(d);
    if (reset) {
      edit(d.settings);
      version(d.revision);
    }
    const current = d.jobs[0];
    if (last.current && current?.finished) {
      say(
        current.problem
          ? ""
          : current.kind === "verify"
            ? ui("Проверка завершена")
            : ui("Копия создана и проверена"),
      );
      refresh();
    }
    last.current = current && !current.finished;
  }
  const active = data?.jobs[0] && !data.jobs[0].finished;
  useEffect(() => {
    load(true).catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    const t = setInterval(
      () => {
        if (!busy) load().catch((e) => warn(e.message));
      },
      active ? 1600 : 30000,
    );
    return () => clearInterval(t);
  }, [active, busy]);
  if (!data || !form)
    return <p role="status">{error || ui("Загружаю сведения о хранилище…")}</p>;
  const locked = busy || active;
  const dirty = Object.keys(form).some((k) => form[k] !== data.settings[k]);
  const change = (key, value) => {
    edit({ ...form, [key]: value });
    say("");
    warn("");
    if (key === "folder") space(null);
  };
  async function run(action, id) {
    if (locked) return;
    if (
      action === "backupSave" &&
      form.days &&
      (form.days !== data.settings.days ||
        form.folder !== data.settings.folder) &&
      !confirm(
        (ui("После успешного запуска по расписанию Doclio удалит свои автоматические копии старше") + " ") +
          form.days +
          (" " + ui("дн. в выбранной папке. Сохранить?")),
      )
    )
      return;
    wait(true);
    warn("");
    say("");
    try {
      const result = await api(action, { ...form, revision, id });
      if (action === "backupCheck") {
        space(result.free);
        say(ui("Запись и удаление тестового файла прошли успешно."));
      } else if (action === "backupSave") say(ui("Настройки сохранены"));
      else {
        toggle(true);
        last.current = true;
      }
      await load(action === "backupSave");
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const latest = data.jobs[0],
    good = data.jobs.find((j) => j.kind !== "verify" && j.digest && !j.removed);
  return (
    <div className="maintenance">
      <div className="bkStats">
        <div>
          <Database />{ui("База данных")}<strong>{fmt(data.size)}</strong>
        </div>
        <div>
          <Archive />{ui("Копии Doclio")}<strong>{fmt(data.total)}</strong>
        </div>
        <div>
          <Clock3 />{ui("Следующая копия")} <strong>{data.due ? date(data.due) : ui("Вручную")}</strong>
        </div>
      </div>
      <div className="bkRow">
        <div>
          <strong>{ui("Последняя копия")}</strong>
          <small>
            {good
              ? date(good.finished) + " · " + fmt(good.bytes)
              : ui("Пока нет копий из этого раздела")}
          </small>
        </div>
        <button
          className="primary"
          disabled={locked || dirty}
          onClick={() => run("backupRun")}
        >
          <Play />{ui("Создать копию")} </button>
      </div>
      {active && (
        <p role="status">
          <LoaderCircle />
          {latest.kind === "verify"
            ? ui("Проверяю архив…")
            : ui("Создаю и проверяю архив…")}{" "}{ui("Можно закрыть окно.")} </p>
      )}
      {dirty && (
        <small>{ui("Чтобы создать копию с новыми параметрами, сохраните настройки.")} </small>
      )}
      {latest?.problem && (
        <p role="alert">
          <AlertCircle />
          {latest.problem}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {message && (
        <p role="status">
          <CheckCircle2 />
          {message}
        </p>
      )}
      <div className="bkTabs">
        {[ui("Настройки"), ui("История")].map((label, i) => (
          <button
            key={i}
            aria-pressed={history === !!i}
            onClick={() => toggle(!!i)}
          >
            {label}
          </button>
        ))}
      </div>
      {!history ? (
        <fieldset disabled={locked}>
          <label>{ui("Папка на сервере")} <input
              value={form.folder}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => change("folder", e.target.value)}
            />
          </label>
          <small>
            {data.container
              ? ui("Подключите диск или сетевой ресурс к /backups. Выберите /backups или существующую подпапку.")
              : data.windows
                ? (english ? "For example, D:\\Backups\\Doclio or \\\\NAS\\Backups\\Doclio. The service account must be able to write to this existing folder." : String.raw`Например, D:\Backups\Doclio или \\NAS\Backups\Doclio. Папка должна существовать и быть доступна на запись учётной записи сервера.`)
                : ui("Укажите существующий каталог на сервере или точку монтирования сетевой папки.")}{" "}{ui("Храните архивы только в доверенной папке с ограниченным доступом.")} </small>
          <div className="bkRow">
            <button className="bkCheck" onClick={() => run("backupCheck")}>
              <FolderCheck />{ui("Проверить папку")} </button>
            {free != null && <small>{ui("Свободно")} {fmt(free)}</small>}
          </div>
          <div className="bkFields">
            <label>{ui("Расписание")} <select
                value={form.frequency}
                onChange={(e) => change("frequency", e.target.value)}
              >
                <option value="off">{ui("Только вручную")}</option>
                <option value="daily">{ui("Ежедневно")}</option>
                <option value="weekly">{ui("Еженедельно")}</option>
              </select>
            </label>
            {form.frequency === "weekly" && (
              <label>{ui("День недели")} <select
                  value={form.day}
                  onChange={(e) => change("day", Number(e.target.value))}
                >
                  {[
                    ui("Воскресенье"),
                    ui("Понедельник"),
                    ui("Вторник"),
                    ui("Среда"),
                    ui("Четверг"),
                    ui("Пятница"),
                    ui("Суббота"),
                  ].map((d, i) => (
                    <option key={i} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.frequency !== "off" && (
              <label>{ui("Время сервера")} <input
                  type="time"
                  value={form.time}
                  onChange={(e) => change("time", e.target.value)}
                />
              </label>
            )}
          </div>
          {form.frequency !== "off" && (
            <>
              <small>{ui("Часовой пояс сервера ·")} {data.zone}{ui(". Пропущенный запуск выполнится после включения Doclio.")} </small>
              <label>{ui("Хранить автоматические копии")} <select
                  value={form.days}
                  onChange={(e) => change("days", Number(e.target.value))}
                >
                  {[0, 7, 14, 30, 60, 90, 180, 365].map((n) => (
                    <option key={n} value={n}>
                      {n ? n + (" " + ui("дн.")) : ui("Без ограничения")}
                    </option>
                  ))}
                </select>
              </label>
              <small>{ui("Очистка выполняется после успешной автоматической копии в этой папке. Ручные архивы сохраняются.")} </small>
            </>
          )}
          <div className="bkRow">
            <small>{ui("Архив включает все пространства, вложения и учётные записи.")} </small>
            <button
              className="primary"
              disabled={!dirty || !form.folder.trim()}
              onClick={() => run("backupSave")}
            >{ui("Сохранить настройки")} </button>
          </div>
        </fieldset>
      ) : (
        <div className="bkHistory">
          <small>{ui("Последние 100 операций. Проверка сверяет SHA-256 и читает архив через pg_restore.")} </small>
          {!latest && <p>{ui("Здесь появятся результаты копирования и проверок.")}</p>}
          {data.jobs.map((j) => (
            <div key={j.id}>
              <div className="bkRow">
                <strong>
                  {j.kind === "verify"
                    ? ui("Проверка")
                    : j.kind === "manual"
                      ? ui("Ручная копия")
                      : ui("По расписанию")}{" "}
                  ·{" "}
                  {j.removed
                    ? ui("Удалена")
                    : j.problem
                      ? ui("Ошибка")
                      : j.finished
                        ? ui("Успешно")
                        : ui("В процессе")}
                </strong>
                {j.kind !== "verify" && j.digest && !j.removed && (
                  <button
                    className="bkCheck"
                    disabled={locked}
                    onClick={() => run("backupVerify", j.id)}
                  >
                    <ShieldCheck />{ui("Проверить")} </button>
                )}
              </div>
              <small>
                {date(j.started)} · {j.name || ui("Система")}
                {j.bytes ? " · " + fmt(j.bytes) : ""}
              </small>
              <small>
                {j.folder}
                {data.windows ? "\\" : "/"}
                {j.filename}
              </small>
              {j.problem && <p role="alert">{j.problem}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
