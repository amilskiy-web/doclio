/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { english, ui } from "./locale.mjs";
export function LanguagePicker({editing = false}) {
  return <label className="languagePicker">
    {english ? 'Language' : 'Язык'}
    <select disabled={editing} title={editing ? ui("Завершите редактирование, чтобы сменить язык") : undefined} value={english ? "en" : "ru"} onChange={event => {
      localStorage.setItem("doclio.language", event.target.value);
      location.reload();
    }}>
      <option value="en" lang="en">English</option>
      <option value="ru" lang="ru">Русский</option>
    </select>
  </label>;
}

import React, { useState } from "react";
import {
  ChevronRight,
  Plug,
  KeyRound,
  HardDrive,
  Users,
  LogOut,
  Sparkles,
  Search,
  X,
} from "lucide-react";
import { ThemeButton } from "./space";
import { Badge, num } from "./workspace";
import { features } from "./edition/client";

export function Preferences({
  editing,
  user,
  initials,
  spaces,
  open,
  access,
  settings,
  logout,
  api,
  load,
  notice,
  runtime,
}) {
  const [query, setQuery] = useState("");
  const needle = query.toLowerCase().trim();
  const match = (text) => text.toLowerCase().includes(needle);
  const owned = spaces.filter(
    (s) =>
      s.role === "owner" &&
      match((ui("пространства доступ права название значок иконка роли") + " ") + s.title),
  );
  const [saving, setSaving] = useState(false);
  const switches = user.admin
    ? (features.adminSwitches?.(runtime) || []).filter((x) =>
        match(x.title + " " + x.hint),
      )
    : [];
  const admin = user.admin
    ? [
        [ui("Участники"), Users, ui("Сотрудники, группы и журнал действий"), access],
        [
          "Doclio AI",
          Sparkles,
          ui("Подключения, модели и индекс базы знаний"),
          () => open("Doclio AI"),
          ui("ии искусственный интеллект векторы эмбеддинги чат api поиск"),
        ],
        [
          ui("Резервное копирование и обслуживание"),
          HardDrive,
          ui("Хранилище, расписание и проверка архивов"),
          null,
          ui("backup бэкап бекап сеть папка"),
        ],
        ...(features.adminSettings || []),
      ].filter(([title, , description, , tags]) =>
        match([title, description, tags].join(" ")),
      )
    : [];
  const integrations = match(ui("API MCP агенты токены интеграции"));
  const personal = match(ui("тема светлая тёмная темная оформление интерфейс"));
  const password = match(ui("сменить пароль безопасность вход"));
  return (
    <div className="preferences">
      <div className="prefIdentity">
        <b>{initials}</b>
        <div>
          <strong>{user.name}</strong>
          <small>{user.admin ? ui("Администратор") : ui("Сотрудник")}</small>
        </div>
        <button onClick={logout}>
          <LogOut size={16} />{ui("Выйти")} </button>
      </div>
      <LanguagePicker editing={editing} />
      {(user.admin || spaces.some((s) => s.role === "owner")) && (
        <div className="prefSearch">
          <Search size={17} />
          <input
            aria-label={ui("Поиск настроек")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("Найти настройку или пространство")}
          />
          {query && (
            <button aria-label={ui("Очистить поиск")} onClick={() => setQuery("")}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
      {(personal || password || integrations) && (
        <>
          <h3>{ui("Личные настройки")}</h3>
          <div className="prefGroup">
            {personal && (
              <div className="prefTheme">
                <strong>{ui("Тема интерфейса")}</strong>
                <ThemeButton choices />
              </div>
            )}
            {integrations && (
              <button onClick={() => open(ui("API и MCP"))}>
                <Plug size={18} />
                <span>{ui("API и MCP")}<small>{ui("Личные токены доступа для агентов")}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
            {password &&
              (features.passwordHint?.(user) ? (
                <div className="prefHint">{features.passwordHint(user)}</div>
              ) : (
                <button onClick={() => open(ui("Смена пароля"))}>
                  <KeyRound size={18} />
                  <span>{ui("Сменить пароль")}</span>
                  <ChevronRight size={16} />
                </button>
              ))}
          </div>
        </>
      )}
      {(admin.length > 0 || switches.length > 0) && (
        <>
          <h3>{ui("Администрирование")}</h3>
          <div className="prefGroup">
            {admin.map(([title, Icon, description, action]) => (
              <button
                key={title}
                aria-label={title}
                onClick={action || (() => open(title))}
              >
                <Icon size={19} />
                <span>
                  {title}
                  <small>{description}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {switches.map(
              ({ title, icon: Icon, hint, enabled, action, confirmOff }) => (
                <button
                  key={action}
                  role="switch"
                  aria-checked={enabled}
                  aria-label={title}
                  disabled={saving}
                  onClick={async () => {
                    if (enabled && confirmOff && !confirm(confirmOff)) return;
                    setSaving(true);
                    try {
                      await api(action, { enabled: !enabled });
                      await load();
                      notice(title + (enabled ? (" " + ui("выключено")) : (" " + ui("включено"))));
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  <Icon size={19} />
                  <span>
                    {title}
                    <small>{hint}</small>
                  </span>
                  <b className="prefSwitch" />
                </button>
              ),
            )}
          </div>
        </>
      )}
      {!!owned.length && (
        <>
          <h3>{ui("Пространства ·")} {owned.length}</h3>
          <div className="prefGroup">
            {owned.map((s) => (
              <button
                key={s.id}
                aria-label={(ui("Настройки") + " ") + s.title}
                onClick={() => settings(s)}
              >
                <Badge n={num(s)} />
                <span>{s.title}</span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </>
      )}
      {!personal &&
        !integrations &&
        !password &&
        !admin.length &&
        !switches.length &&
        !owned.length && (
          <p role="status">{ui("Ничего не найдено. Попробуйте другое название.")}</p>
        )}
    </div>
  );
}
