/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import React, { useEffect, useState } from "react";
import "./ai-panel.css";
const tasks = {
  chat: ui("Чат"),
  embeddings: ui("Векторный поиск"),
  summary: ui("Резюме"),
  edit: ui("Редактирование"),
};
import { IndexStatus } from "./knowledge.jsx";
export function AISettings({ api }) {
  const [data, set] = useState(),
    [dirty, change] = useState(false),
    [busy, wait] = useState(false),
    [message, tell] = useState(""),
    [models, list] = useState({}),
    [results, report] = useState({});
  useEffect(() => {
    api("aiSettings")
      .then(set)
      .catch((e) => tell(e.message));
  }, [api]);
  if (!data) return <p role="status">{message || ui("Загружаем настройки…")}</p>;
  const { config, targets, revision } = data,
    { mode, connections, assignments } = config;
  function update(x) {
    set({
      ...data,
      config: {
        ...config,
        ...(x.mode === "cloud" || x.assignments || x.connections
          ? { library: false }
          : {}),
        ...x,
      },
    });
    change(true);
    report({});
    tell("");
  }
  function modify(c, x) {
    update({
      connections: connections.map((i) => (i === c ? { ...i, ...x } : i)),
    });
    if (x.url) list({ ...models, [c.id]: [] });
  }
  function remove(c) {
    update({
      connections: connections.filter((i) => i !== c),
      assignments: Object.fromEntries(
        Object.entries(assignments).filter(([, v]) => v.id !== c.id),
      ),
    });
  }
  function allowed(c) {
    return (
      !busy &&
      !dirty &&
      mode !== "off" &&
      c?.enabled &&
      targets.some(
        (t) => t.url === c.url && (mode === "cloud" || t.zone === "local"),
      )
    );
  }
  async function run(action, params, key) {
    wait(true);
    tell("");
    try {
      const res = await api(action, { revision, ...params });
      if (action === "aiSave") {
        set(res);
        change(false);
        tell(ui("Сохранено"));
        return;
      }
      if (action === "aiModels")
        list({ ...models, [params.id]: res.ok ? res.value : [] });
      report({
        ...results,
        [key]: res.ok
          ? action === "aiModels"
            ? (ui("Доступно моделей —") + " ") + res.value.length
            : res.value
          : res.error,
      });
    } catch (e) {
      tell(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="aiPanel">
      <fieldset disabled={busy}>
        <div className="aiModes">
          {Object.entries({
            off: ui("Выключено"),
            local: ui("Только локально"),
            cloud: ui("Локально и в облаке"),
          }).map(([v, label]) => (
            <button
              key={v}
              aria-pressed={mode === v}
              onClick={() => update({ mode: v })}
            >
              {label}
            </button>
          ))}
        </div>
        <p>
          {mode === "off"
            ? ui("Запросы к моделям отключены.")
            : mode === "local"
              ? ui("Разрешены только серверы в локальной сети.")
              : ui("Разрешены запросы к внешним API.")}{" "}{ui("Проверки используют тестовые фразы без документов.")} </p>
        <div className="line">
          <strong>{ui("Подключения")}</strong>
          <span />
          <button
            disabled={!targets.length || connections.length >= 16}
            onClick={() =>
              update({
                connections: [
                  ...connections,
                  {
                    id: crypto.randomUUID(),
                    url: targets[0].url,
                    name: (ui("Сервер") + " ") + (connections.length + 1),
                    timeout: 30,
                    enabled: true,
                  },
                ],
              })
            }
          >{ui("+ Добавить")} </button>
        </div>
        {!targets.length && (
          <p>{ui("Задайте AI_LOCAL_URLS или AI_CLOUD_URLS в .env и перезапустите сервер.")} </p>
        )}
        {connections.map((c) => {
          const target = targets.find((t) => t.url === c.url);
          return (
            <div key={c.id} className="aiCard">
              <div className="aiGrid">
                <label>{ui("Название")} <input
                    value={c.name}
                    maxLength={80}
                    onChange={(e) => modify(c, { name: e.target.value })}
                  />
                </label>
                <label>{ui("Адрес API")} <select
                    value={c.url}
                    onChange={(e) => modify(c, { url: e.target.value })}
                  >
                    {!target && <option value={c.url}>{ui("Адрес удалён")}</option>}
                    {targets.map((t) => (
                      <option key={t.url}>{t.url}</option>
                    ))}
                  </select>
                </label>
                <label>{ui("Тайм-аут, с")} <input
                    type="number"
                    min={2}
                    max={120}
                    value={c.timeout}
                    onChange={(e) =>
                      modify(c, { timeout: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <div className="aiActions">
                <label>
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={(e) => modify(c, { enabled: e.target.checked })}
                  />{" "}{ui("Включено")} </label>
                <small>
                  {target
                    ? (target.zone === "cloud" ? ui("Облако") : ui("Локально")) +
                      (target.key ? (" " + ui("· ключ задан")) : (" " + ui("· без ключа")))
                    : ui("Нет доступа")}
                </small>
                <button
                  disabled={!allowed(c)}
                  onClick={() => run("aiModels", { id: c.id }, c.id)}
                >{ui("Получить модели")} </button>
                <button onClick={() => remove(c)}>{ui("Удалить")}</button>
              </div>
              <small role="status">
                {results[c.id]} {models[c.id]?.join(", ")}
              </small>
            </div>
          );
        })}
        {!!connections.length && (
          <>
            <h3>{ui("Модели по задачам")}</h3>
            {Object.entries(tasks).map(([task, name]) => {
              const a = assignments[task] || { id: "", model: "" },
                c = connections.find((i) => i.id === a.id);
              const assign = (v) =>
                update({ assignments: { ...assignments, [task]: v } });
              return (
                <div className="aiTask" key={task}>
                  <div className="aiActions">
                    <strong>{name}</strong>
                    <select
                      aria-label={name}
                      value={a.id}
                      onChange={(e) =>
                        assign({ id: e.target.value, model: "" })
                      }
                    >
                      <option value="">{ui("Не назначено")}</option>
                      {connections.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                    <input
                      disabled={!c}
                      placeholder={ui("ID модели")}
                      aria-label={(ui("Модель ·") + " ") + name}
                      list={"models-" + task}
                      value={a.model}
                      onChange={(e) => assign({ ...a, model: e.target.value })}
                    />
                    <datalist id={"models-" + task}>
                      {models[a.id]?.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                    <button
                      disabled={!allowed(c) || !a.model}
                      onClick={() => run("aiProbe", { task }, task)}
                    >{ui("Проверить")} </button>
                    {task === "chat" && (
                      <button
                        disabled={!allowed(c) || !a.model}
                        onClick={() =>
                          run("aiProbe", { task, stream: true }, task)
                        }
                      >{ui("Поток")} </button>
                    )}
                  </div>
                  <small role="status">{results[task]}</small>
                </div>
              );
            })}
          </>
        )}
        <label className="libraryConsent">
          <input
            type="checkbox"
            checked={!!config.library}
            onChange={(e) => update({ library: e.target.checked })}
          />{" "}{ui("Разрешить обработку базы знаний выбранными моделями")} </label>
        <p>{ui("Модель эмбеддингов получит все опубликованные документы, включая закрытые пространства. Модель чата получит вопрос и доступные пользователю фрагменты. По запросу сотрудника помощник передаст модели редактирования или резюме выбранный текст, черновик, задание или публикацию. В облачном режиме данные могут покинуть сеть.")} </p>
      </fieldset>
      <IndexStatus api={api} revision={revision} />
      <div className="aiActions">
        <span role="status">
          {busy
            ? ui("Выполняется…")
            : message || (dirty ? ui("Сохраните изменения для проверки") : "")}
        </span>
        <button
          className="primary"
          disabled={!dirty || busy}
          onClick={() => run("aiSave", { config })}
        >{ui("Сохранить")} </button>
      </div>
    </div>
  );
}
