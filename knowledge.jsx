/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Search,
  ArrowUp,
  FileText,
  Square,
  RotateCw,
  History,
  Plus,
  Trash2,
} from "lucide-react";
import "./knowledge.css";
import { AiMarkdown } from "./ai-markdown";
import { Calculation } from "./calculations";
export function IndexStatus({ api, revision }) {
  const [stats, set] = useState(),
    [error, warn] = useState("");
  useEffect(() => {
    let stop = false;
    const read = () =>
      api("indexStatus")
        .then((s) => {
          if (!stop) {
            set(s);
            warn("");
          }
        })
        .catch((e) => {
          if (!stop) warn(e.message);
        });
    read();
    const timer = setInterval(read, 5000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [revision, api]);
  if (error || !stats) return <small>{error || ui("Проверяем индекс…")}</small>;
  return (
    <div className="kbStatus">
      <div className="line">
        <strong>{ui("Индекс публикаций")}</strong>
        <span />
        <button
          title={ui("Обновить индекс")}
          onClick={() =>
            api("indexStatus", { retry: true })
              .then(set)
              .catch((e) => warn(e.message))
          }
        >
          <RotateCw size={15} /> {ui("Обновить")} </button>
      </div>
      <p>{ui("Документы")} {stats.indexed} {ui("из")} {stats.total} {ui("· Фрагменты")} {stats.parts} ·{" "}
        {stats.semantic
          ? (ui("Векторы") + " ") + stats.ready + (" " + ui("из") + " ") + stats.parts
          : ui("Векторный поиск выключен")}{" "}{ui("· Чат")} {stats.chat ? ui("включён") : ui("выключен")}
      </p>
      {stats.semantic && (
        <progress max={stats.parts || 1} value={stats.ready} />
      )}
      {stats.semantic && (
        <button
          onClick={() => {
            if (confirm(ui("Пересчитать векторы всех публикаций текущей моделью?")))
              api("indexStatus", { rebuild: true })
                .then(set)
                .catch((e) => warn(e.message));
          }}
        >{ui("Перестроить векторный индекс")} </button>
      )}
      {stats.issue && <p role="alert">{stats.issue}</p>}
    </div>
  );
}
export function Knowledge({ api, doc, space, docs, visit }) {
  const [scope, area] = useState(doc ? "page" : space ? "space" : "all"),
    [chat, mode] = useState(true),
    [q, type] = useState(""),
    [turns, show] = useState([]),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [follow, link] = useState(true),
    [thread, setThread] = useState(null),
    [list, setList] = useState(null),
    [partial, preview] = useState(""),
    [pending, pendingQuestion] = useState("");
  const initial = doc ? "page" : space ? "space" : "all";
  const help = scope === "help";
  const [article, expand] = useState(null);
  function reset(next = initial) {
    expand(null);
    setThread(null);
    setList(null);
    area(next);
    show([]);
    warn("");
    link(true);
    type("");
    preview("");
  }
  async function history(action = "chatList", id) {
    wait(true);
    warn("");
    try {
      if (action === "chatDelete") {
        if (!confirm(ui("Удалить диалог и все его сообщения?"))) return;
        await api(action, { id });
        if (thread?.id === id) reset();
      }
      if (action === "chatRead") {
        const d = await api(action, { id });
        reset(d.page ? "page" : d.space ? "space" : "all");
        mode(true);
        show(d.turns);
        setThread({
          id: d.id,
          version: d.version,
          page: d.page,
          space: d.space,
        });
      } else setList(await api("chatList"));
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const current = useRef(),
    end = useRef(),
    input = useRef();
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [turns, busy, partial, list]);
  const valid = turns.every((t) =>
    [...t.sources, ...(t.choices || [])].every(
      (x) =>
        (help && x.help) ||
        docs.some(
          (d) => d.id === x.id && d.rev === x.rev && d.space === x.space,
        ),
    ),
  );
  useEffect(() => {
    if (!valid) {
      current.current?.abort();
      reset();
      warn(ui("Доступ или версия изменились. Повторите запрос."));
    }
  }, [valid]);
  async function ask(e, calc) {
    e?.preventDefault();
    const question = calc?.q ?? q;
    if (!question.trim() || busy) return;
    const c = new AbortController();
    current.current = c;
    wait(true);
    warn("");
    try {
      pendingQuestion(question);
      expand(null);
      const save = !help && !!(chat || calc);
      const r = await api(
        "knowledge",
        {
          help,
          q: question,
          chat: calc ? true : chat,
          calculate: !!calc,
          table: calc?.table,
          plan: calc?.plan,
          manual: calc?.manual,
          save,
          stream: save,
          context: follow,
          dialog: thread?.id,
          version: thread?.version,
          space: scope === "space" ? (thread?.space ?? space) : null,
          page: scope === "page" ? (thread?.page ?? doc?.id) : null,
        },
        c.signal,
        (text) => {
          if (!c.signal.aborted) preview(text);
        },
      );
      if (!c.signal.aborted) {
        if (save)
          setThread({
            id: r.dialog,
            version: r.version,
            page: scope === "page" ? (thread?.page ?? doc?.id) : null,
            space: scope === "space" ? (thread?.space ?? space) : null,
          });
        show([...(save ? turns : []), { ...r, q: question }]);
        if (!calc) type("");
      }
    } catch (e) {
      if (!c.signal.aborted) {
        if ([401, 403, 409].includes(e.status)) reset();
        warn(e.message);
      }
    } finally {
      preview("");
      pendingQuestion("");
      wait(false);
      input.current?.focus();
    }
  }
  async function openSource(x) {
    if (help && x.help) {
      expand(article === x.id ? null : x.id);
      return;
    }
    try {
      const latest = await api("page", { id: x.id });
      if (latest.rev !== x.rev) {
        reset();
        warn(ui("Источник обновился. Повторите поиск."));
        return;
      }
      visit(x);
    } catch {
      reset();
      warn(ui("Нет доступа к источнику"));
    }
  }
  return (
    <div className="kb">
      <div className="kbTools">
        <button
          aria-pressed={chat}
          disabled={busy}
          onClick={() => {
            if (!chat) reset(scope);
            mode(true);
          }}
        >
          <Sparkles size={16} />{ui("Чат")} </button>
        <button
          aria-pressed={!chat}
          disabled={busy}
          onClick={() => {
            reset(scope);
            mode(false);
          }}
        >
          <Search size={16} />{ui("Поиск")} </button>
        <select
          aria-label={ui("Область поиска")}
          disabled={busy}
          value={scope}
          onChange={(e) => {
            reset(e.target.value);
          }}
        >
          <option value="all">{ui("Вся база")}</option>
          <option value="help">{ui("Справка Doclio")}</option>
          {(space || thread?.space) && (
            <option value="space">
              {thread?.space && thread.space !== space
                ? ui("Пространство диалога")
                : ui("Это пространство")}
            </option>
          )}
          {(doc || thread?.page) && (
            <option value="page">
              {thread?.page && thread.page !== doc?.id
                ? ui("Документ диалога")
                : ui("Этот документ")}
            </option>
          )}
        </select>
      </div>
      {chat && !help && (
        <div className="kbActions">
          <button
            disabled={busy}
            aria-pressed={!!list}
            onClick={() => (list ? setList(null) : history())}
          >
            <History size={16} /> {ui("История")} </button>
          <button
            disabled={busy}
            onClick={() => {
              reset();
              input.current?.focus();
            }}
          >
            <Plus size={16} /> {ui("Новый чат")} </button>
        </div>
      )}
      {list ? (
        <div className="kbLog kbHistory">
          <strong>{ui("Мои диалоги")}</strong>
          {!list.length && <p>{ui("Здесь появятся сохранённые диалоги.")}</p>}
          {list.map((d) => (
            <div key={d.id}>
              <button
                aria-current={thread?.id === d.id}
                disabled={busy || !d.title}
                onClick={() => history("chatRead", d.id)}
              >
                <strong>
                  {d.title || ui("Источники изменились или недоступны")}
                </strong>
                <small>
                  {new Date(d.updated).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}{ui("· Вопросов")} {d.version}
                </small>
              </button>
              <button
                disabled={busy}
                aria-label={ui("Удалить диалог")}
                onClick={() => history("chatDelete", d.id)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="kbLog" aria-live="polite">
          {!turns.length && !busy && (
            <div className="kbIntro">
              <Sparkles size={30} />
              <h3>{chat ? ui("Что хотите узнать?") : ui("Найти в публикациях")}</h3>
              <p>
                {help
                  ? ui("Только руководство пользователя. Вопросы не сохраняются в истории.")
                  : ui("Ищу в доступных документах и строках таблиц. К результатам приложу источники.")}
              </p>
              {!help && (
                <button onClick={() => reset("help")}>{ui("Справка Doclio")}</button>
              )}
              {chat && !help && (
                <button
                  onClick={() =>
                    ask(null, { q: ui("Расчёт по таблице"), manual: true })
                  }
                >{ui("Рассчитать по таблице")} </button>
              )}
              {(help
                ? [
                    ui("Как закрепить шапку таблицы?"),
                    ui("Как подключить агента по MCP?"),
                    ui("Как загрузить документ?"),
                  ]
                : [
                    ui("Кто отвечает за billing-core?"),
                    ui("Какие сервисы работают в PROD?"),
                  ]
              ).map((value) => (
                <button
                  key={value}
                  onClick={() => {
                    type(value);
                    input.current.focus();
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
          )}
          {valid &&
            turns.map((t, i) => (
              <div className="kbTurn" key={i}>
                <div className="kbQuestion">{t.q}</div>
                {t.answer && (
                  <AiMarkdown
                    className="kbAnswer"
                    text={t.answer}
                    sources={t.sources}
                    openSource={openSource}
                  />
                )}
                {t.message && <p>{ui(t.message)}</p>}
                {t.calculation && (
                  <Calculation
                    turn={t}
                    busy={busy}
                    run={(table, plan) =>
                      ask(null, {
                        q: plan ? ui("Пересчёт по заданным условиям") : t.q,
                        table,
                        plan,
                        manual: t.manual,
                      })
                    }
                  />
                )}
                {t.partial && (
                  <small>{ui("Индекс ещё строится. Результаты могут быть неполными.")} </small>
                )}
                {!!t.sources.length && (
                  <p>
                    {help
                      ? ui("Справка Doclio")
                      : t.calculation
                        ? ui("Расчёт по публикации")
                        : t.semantic
                          ? ui("Текст и смысл")
                          : ui("Текстовый поиск")}{" "}{ui("· Источники")} </p>
                )}
                {t.sources.map((x, j) => (
                  <button
                    key={j}
                    className="kbSource"
                    aria-expanded={x.help ? article === x.id : undefined}
                    onClick={() => openSource(x)}
                  >
                    <strong>
                      <FileText size={15} /> [{j + 1}] {x.title} · v{x.rev}
                    </strong>
                    {(x.folder || x.section) && (
                      <small>
                        {[x.folder, x.section].filter(Boolean).join(" / ")}
                      </small>
                    )}
                    <span
                      style={
                        x.help && article === x.id
                          ? { display: "block" }
                          : undefined
                      }
                    >
                      {x.body}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          {busy && pending && (
            <>
              <div className="kbQuestion">{pending}</div>
              {partial ? (
                <>
                  <small>{ui("Формирую ответ · источники ещё не проверены")}</small>
                  <AiMarkdown className="kbStream" text={partial} />
                </>
              ) : (
                <p role="status">{ui("Ищу подходящие фрагменты…")}</p>
              )}
            </>
          )}
          <div ref={end} />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!list && (
        <form onSubmit={ask}>
          {chat && !!thread && (
            <label>
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => link(e.target.checked)}
              />{" "}{ui("Учитывать предыдущие ответы")} </label>
          )}
          <div className="kbCompose">
            <textarea
              ref={input}
              rows={2}
              autoFocus
              readOnly={busy}
              maxLength={700}
              value={q}
              onChange={(e) => type(e.target.value)}
              placeholder={chat ? ui("Задайте вопрос…") : ui("Что найти?")}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                )
                  ask(e);
              }}
            />
            {busy ? (
              <button
                type="button"
                key="cancel"
                aria-label={ui("Остановить")}
                onClick={() => current.current?.abort()}
              >
                <Square size={17} />
              </button>
            ) : (
              <button
                type="submit"
                key="send"
                className="primary"
                aria-label={ui("Отправить")}
                disabled={!q.trim()}
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
          <small>
            {chat
              ? ui("Диалог сохраняется в вашей истории. Сверяйте ответ с источниками.")
              : ui("Поисковые запросы не сохраняются.")}
          </small>
        </form>
      )}
    </div>
  );
}
