/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import { features } from "./edition/client";
import React, { useState } from "react";
import {
  Plus,
  Shield,
  Users,
  History,
  Folder,
  KeyRound,
  Lock,
  Unlock,
  ChevronRight,
  ChevronDown,
  Trash2,
  Check,
} from "lucide-react";
import "./manage.css";
const levels = ["", "reader", "editor", "owner"];
const names = [ui("Нет доступа"), ui("Читатель"), ui("Редактор"), ui("Владелец")];
const roleName = (r) => names[levels.indexOf(r || "")];
export function Roles({ value, change, label }) {
  return (
    <select
      aria-label={label}
      value={value || ""}
      onChange={(e) => change(e.target.value)}
    >
      {levels.map((r, i) => (
        <option key={r} value={r}>
          {names[i]}
        </option>
      ))}
    </select>
  );
}
export function Grants({ people, teams, s, roles, R, groups, G }) {
  const [q, find] = useState("");
  return (
    <>
      <h3>{ui("Группы")}</h3>
      {teams.length === 0 && (
        <small>{ui("Групп пока нет. Администратор создаёт их в разделе «Участники».")} </small>
      )}
      {teams.map((t) => (
        <div className="person line" key={t.id}>
          <Users />
          <span>
            {t.title}
            <small>{ui("Участников ·")} {t.people.length}</small>
          </span>
          <Roles
            label={t.title}
            value={groups[t.id] ?? t.role}
            change={(r) => G({ ...groups, [t.id]: r })}
          />
        </div>
      ))}
      <h3>{ui("Личные права")}</h3>
      <small>{ui("Действует самая высокая роль из личных и групповых назначений.")} </small>
      <input
        className="peopleSearch"
        placeholder={ui("Имя или логин")}
        value={q}
        onChange={(e) => find(e.target.value)}
      />
      {people
        .filter((p) =>
          (p.name + " " + p.login).toLowerCase().includes(q.toLowerCase()),
        )
        .sort((a, b) => Number(a.admin) - Number(b.admin))
        .map((p) => {
          const inherited = teams.filter(
            (t) => t.people.includes(p.id) && (groups[t.id] ?? t.role),
          );
          const direct = roles[p.id] ?? p.roles?.[s.id] ?? "";
          const effective = Math.max(
            levels.indexOf(direct),
            ...inherited.map((t) => levels.indexOf(groups[t.id] ?? t.role)),
          );
          return (
            <div className="person line" key={p.id}>
              <span>
                {p.name} · {p.login}
                <small>
                  {p.blocked ? ui("Заблокирован") : names[effective]}
                  {inherited
                    .map(
                      (t) =>
                        " · " +
                        t.title +
                        " (" +
                        roleName(groups[t.id] ?? t.role) +
                        ")",
                    )
                    .join("")}
                </small>
              </span>
              <Roles
                label={p.login}
                value={direct}
                change={(r) => R({ ...roles, [p.id]: r })}
              />
            </div>
          );
        })}
    </>
  );
}
export function Password({ api, done, forced = false }) {
  const [problem, error] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      className="passForm"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        if (data.password !== data.repeat) return error(ui("Пароли не совпадают"));
        wait(true);
        try {
          await api("password", {
            current: data.current,
            password: data.password,
          });
          await done();
        } catch (e) {
          error(e.message);
        } finally {
          wait(false);
        }
      }}
    >
      <h2>{forced ? ui("Замените временный пароль") : ui("Сменить пароль")}</h2>
      <small>{ui("Новый пароль должен содержать не менее 10 символов. Другие активные сеансы будут завершены.")} </small>
      <input
        name="current"
        required
        type="password"
        autoComplete="current-password"
        placeholder={forced ? ui("Временный пароль") : ui("Текущий пароль")}
      />
      <input
        name="password"
        required
        minLength={10}
        type="password"
        autoComplete="new-password"
        placeholder={ui("Новый пароль")}
      />
      <input
        name="repeat"
        required
        minLength={10}
        type="password"
        autoComplete="new-password"
        placeholder={ui("Повторите пароль")}
      />
      {problem && <small role="alert">{problem}</small>}
      <button disabled={busy} className="primary">
        <KeyRound />{ui("Сохранить пароль")} </button>
    </form>
  );
}
export function Management({
  api,
  people,
  teams,
  spaces,
  reload,
  notice,
  me,
  identityOptions,
}) {
  const [domain, provider] = useState(false),
    [tab, T] = useState(0),
    [q, Q] = useState(""),
    [target, choose] = useState(null),
    [team, group] = useState(null),
    [events, log] = useState([]);
  const match = (p) =>
    (p.name + " " + p.login).toLowerCase().includes(q.toLowerCase());
  const refresh = async (action, b) => {
    await api(action, b);
    await reload();
    choose(null);
    group(null);
    Q("");
    notice(ui("Изменения сохранены"));
  };
  const label = {
    space: ui("Пространство"),
    person: ui("Сотрудник"),
    team: ui("Группа"),
    role: ui("Роль"),
    id: ui("Документ"),
    old: ui("Было"),
    path: ui("Путь"),
    title: ui("Название"),
    people: ui("Состав"),
    from: ui("Из пространства"),
  };
  function display(k, v) {
    if (k === "person") return people.find((p) => p.id === v)?.name || v;
    if (k === "people")
      return (
        v.map((id) => display("person", id)).join(", ") || ui("нет участников")
      );
    if (k === "space" || k === "from")
      return spaces.find((s) => s.id === v)?.title || v;
    if (k === "team") return teams.find((t) => t.id === v)?.title || v;
    if (k === "role") return roleName(v) || v;
    return v || ui("корень");
  }
  return (
    <div className="management">
      <div className="tabs">
        {[
          [Shield, ui("Сотрудники")],
          [Users, ui("Группы")],
          [History, ui("Журнал")],
        ].map(([I, t], i) => (
          <button
            key={t}
            aria-pressed={tab === i}
            onClick={async () => {
              T(i);
              Q("");
              choose(null);
              group(null);
              if (i === 2) log(await api("audit"));
            }}
          >
            <I />
            {t}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <div className="line">
            <input
              placeholder={ui("Поиск сотрудников")}
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <span />
            <button
              className="primary"
              onClick={() => {
                provider(false);
                choose({});
              }}
            >
              <Plus />{ui("Добавить")} </button>
          </div>
          {target && !target.login && (
            <form
              className="editBox"
              onSubmit={async (e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.target));
                await refresh("user", data);
              }}
            >
              <b>{ui("Новый сотрудник")}</b>
              {features.identitySelector?.(identityOptions, domain, provider)}
              <input required name="name" placeholder={ui("Имя и фамилия")} />
              <input
                required
                name="login"
                placeholder={features.loginPlaceholder?.(domain) ?? ui("Логин")}
                autoComplete="off"
              />
              {features.identityHint?.(domain) ?? (
                <>
                  <input
                    required
                    name="password"
                    type="password"
                    minLength={10}
                    autoComplete="new-password"
                    placeholder={ui("Временный пароль от 10 символов")}
                  />
                  <small>{ui("При первом входе потребуется новый пароль. Права можно назначить через настройки пространства или группу.")} </small>
                </>
              )}
              <div className="line">
                <button type="button" onClick={() => choose(null)}>{ui("Отмена")} </button>
                <button className="primary">{ui("Создать аккаунт")}</button>
              </div>
            </form>
          )}
          {people.filter(match).map((p) => (
            <section key={p.id} className="member">
              <div className="line">
                <i>{p.name[0]}</i>
                <span>
                  <b>{p.name}</b>
                  <small>
                    {features.identityLabel?.(p)}
                    {p.login} ·{" "}
                    {p.blocked
                      ? ui("Заблокирован")
                      : p.must_change
                        ? ui("Временный пароль")
                        : p.admin
                          ? ui("Администратор")
                          : ui("Активен")}
                  </small>
                </span>
                {p.id !== me && (
                  <>
                    {!features.external?.(p) && (
                      <button title={ui("Сброс пароля")} onClick={() => choose(p)}>
                        <KeyRound />
                      </button>
                    )}
                    <button
                      title={p.blocked ? ui("Разблокировать") : ui("Заблокировать")}
                      onClick={() =>
                        confirm(
                          (p.blocked
                            ? (ui("Разблокировать") + " ")
                            : (ui("Заблокировать и завершить сеансы для") + " ")) +
                            p.name +
                            "?",
                        ) &&
                        refresh("block", { person: p.id, blocked: !p.blocked })
                      }
                    >
                      {p.blocked ? <Unlock /> : <Lock />}
                    </button>
                  </>
                )}
              </div>
              {target?.id === p.id && (
                <form
                  className="editBox"
                  onSubmit={(e) => {
                    e.preventDefault();
                    refresh("reset", {
                      person: p.id,
                      password: e.target.elements.password.value,
                    });
                  }}
                >
                  <b>{ui("Сброс пароля завершит все сеансы")}</b>
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    placeholder={ui("Новый временный пароль")}
                  />
                  <div className="line">
                    <button type="button" onClick={() => choose(null)}>{ui("Отмена")} </button>
                    <button className="primary">{ui("Сбросить пароль")}</button>
                  </div>
                </form>
              )}
              {p.id !== me && (
                <details>
                  <summary>{ui("Личные права")}</summary>
                  {spaces.map((s) => (
                    <label key={s.id}>
                      {s.title}
                      <Roles
                        label={s.title}
                        value={p.roles?.[s.id]}
                        change={async (role) => {
                          await api("role", {
                            person: p.id,
                            space: s.id,
                            role,
                          });
                          await reload();
                        }}
                      />
                    </label>
                  ))}
                  <small>{ui("Групповые назначения учитываются отдельно в настройках пространства.")} </small>
                </details>
              )}
            </section>
          ))}
        </>
      )}
      {tab === 1 &&
        (team ? (
          <form
            className="editBox"
            onSubmit={(e) => {
              e.preventDefault();
              refresh("team", team);
            }}
          >
            <input
              autoFocus
              required
              placeholder={ui("Название группы")}
              value={team.title}
              onChange={(e) => group({ ...team, title: e.target.value })}
            />
            <input
              placeholder={ui("Поиск сотрудников")}
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            {people.filter(match).map((p) => (
              <label key={p.id} className="line">
                <input
                  type="checkbox"
                  checked={team.people.includes(p.id)}
                  onChange={(e) =>
                    group({
                      ...team,
                      people: e.target.checked
                        ? [...team.people, p.id]
                        : team.people.filter((x) => x !== p.id),
                    })
                  }
                />
                {p.name} · {p.login}
              </label>
            ))}
            <div className="line">
              {team.id && (
                <button
                  type="button"
                  onClick={() =>
                    confirm(ui("Удалить группу и все её назначения доступа?")) &&
                    refresh("deleteTeam", { id: team.id })
                  }
                >{ui("Удалить группу")} </button>
              )}
              <button type="button" onClick={() => group(null)}>{ui("Отмена")} </button>
              <button className="primary">{ui("Сохранить группу")}</button>
            </div>
          </form>
        ) : (
          <>
            <button
              className="primary"
              onClick={() => group({ title: "", people: [] })}
            >
              <Plus />{ui("Новая группа")} </button>
            <p>{ui("Укажите состав группы, затем назначьте ей роль в настройках пространства.")} </p>
            {teams.map((t) => (
              <button className="hit" key={t.id} onClick={() => group(t)}>
                <Users />
                {t.title} · {t.people.length}
                <ChevronRight />
              </button>
            ))}
          </>
        ))}
      {tab === 2 && (
        <>
          <small>{ui("Последние 300 событий")}</small>
          {events.map((e) => (
            <div className="logEntry" key={e.id}>
              <b>{ui(e.action)}</b>
              <small>
                {new Date(e.created).toLocaleString(locale)} · {e.name}
              </small>
              {Object.entries(e.detail).map(([k, v]) => (
                <div key={k}>
                  {label[k] || k} · {display(k, v)}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
export function FolderForm({ paths, space, path, mode, submit }) {
  const old = mode === "edit" ? path : "";
  const [parent, P] = useState(
    old ? old.split("/").slice(0, -1).join("/") : path,
  );
  const [name, N] = useState(old ? old.split("/").at(-1) : "");
  const next = [parent, name.trim()].filter(Boolean).join("/");
  return (
    <form
      className="passForm"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ space: space.id, old, path: next });
      }}
    >
      <label>{ui("Название")} <input
          required
          autoFocus
          maxLength={120}
          pattern="[^/]+"
          placeholder={ui("Название папки")}
          value={name}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      <label>{ui("Родительская папка")} <select value={parent} onChange={(e) => P(e.target.value)}>
          <option value="">{ui("Корень пространства")}</option>
          {paths
            .filter((p) => !old || (p !== old && !p.startsWith(old + "/")))
            .map((p) => (
              <option key={p}>{p}</option>
            ))}
        </select>
      </label>
      <small>
        {space.title} / {next}
      </small>
      {old && (
        <small>{ui("При изменении пути вместе с папкой переместятся вложенные папки и документы.")} </small>
      )}
      <div className="line">
        {old && (
          <button
            type="button"
            title={ui("Удалить пустую папку")}
            onClick={() =>
              confirm(ui("Удалить пустую папку?")) &&
              submit({ space: space.id, old, remove: true })
            }
          >
            <Trash2 />{ui("Удалить")} </button>
        )}
        <span />
        <button className="primary" disabled={next === old || !name.trim()}>
          <Check />{ui("Сохранить")} </button>
      </div>
    </form>
  );
}
export function Branches({
  paths,
  docs,
  parent = "",
  nav,
  s,
  collapsed,
  toggle,
  enter,
  current,
  folder,
  move,
}) {
  const children = paths.filter(
    (p) => p.split("/").slice(0, -1).join("/") === parent,
  );
  return (
    <>
      {children.map((path) => {
        const key = s.id + ":" + path,
          closed = collapsed[key],
          C = closed ? ChevronRight : ChevronDown,
          name = path.split("/").at(-1);
        return (
          <div key={path} className="folder nested">
            <div
              className="line branchFolder"
              onDragOver={(e) => {
                if (
                  e.dataTransfer.types.includes("application/doclio") ||
                  (s.role !== "reader" &&
                    e.dataTransfer.types.includes("Files"))
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.classList.add("landing");
                }
              }}
              onDragLeave={(e) => e.currentTarget.classList.remove("landing")}
              onDrop={(e) => {
                e.currentTarget.classList.remove("landing");
                move(e, s, path);
              }}
            >
              <button
                className="branch"
                aria-label={(closed ? (ui("Развернуть") + " ") : (ui("Свернуть") + " ")) + name}
                aria-expanded={!closed}
                onClick={() => toggle(key)}
              >
                <C />
              </button>
              <button
                className={
                  "folderTitle " +
                  (current === s.id && folder === path ? "active" : "")
                }
                title={path}
                onClick={() => enter(s.id, path)}
              >
                <Folder />
                <span>{name}</span>
              </button>
            </div>
            {!closed && (
              <Branches
                {...{
                  paths,
                  docs,
                  nav,
                  s,
                  collapsed,
                  toggle,
                  enter,
                  current,
                  folder,
                  move,
                }}
                parent={path}
              />
            )}
          </div>
        );
      })}
      {docs
        .filter((d) => d.folder === parent)
        .sort((a, b) => a.v.title.localeCompare(b.v.title, "ru"))
        .map(nav)}
    </>
  );
}
