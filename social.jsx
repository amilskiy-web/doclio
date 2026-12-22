/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import React, { useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  MessageSquare,
  Check,
  Trash2,
  Files,
  ArrowRight,
  Send,
} from "lucide-react";
import "./social.css";
const stamp = (t) =>
  new Date(t).toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
function useFeed(api, action, id, tick) {
  const [data, put] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    api(action, { id })
      .then((r) => {
        if (live) {
          put(r);
          fail("");
        }
      })
      .catch((e) => {
        if (live) {
          put(null);
          fail(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [action, id, tick]);
  return [data, error];
}
export function Alerts({ api, tick, refresh, visit }) {
  const [items, error] = useFeed(api, "alerts", null, tick);
  return (
    <div className="social alerts">
      <div className="line">
        <small>{ui("Сначала непрочитанные · до 100 событий")}</small>
        <span />
        <button
          disabled={!items?.some((i) => !i.seen)}
          onClick={async () => {
            await api("seen", { all: true });
            refresh();
          }}
        >
          <Check />{ui("Прочитать все")} </button>
      </div>
      {error ||
        (!items
          ? ui("Загрузка…")
          : !items.length
            ? ui("Новых событий пока нет")
            : items.map((i) => (
                <button
                  className={"alertRow " + (!i.seen ? "fresh" : "")}
                  key={i.id}
                  onClick={async () => {
                    await api("seen", { alert: i.id });
                    refresh();
                    visit(i);
                  }}
                >
                  {i.thread ? <MessageSquare /> : <Bell />}
                  <span>
                    <b>{i.title}</b>
                    <small>
                      {ui(i.kind)} · {i.actor} · {stamp(i.created)}
                    </small>
                  </span>
                  <ArrowRight />
                </button>
              )))}
    </div>
  );
}
export function Discussion({ api, tick, doc, quote, thread, refresh }) {
  const [data, error] = useFeed(api, "discussion", doc.id, tick);
  const [text, write] = useState(""),
    [reply, to] = useState(null),
    [busy, wait] = useState(false),
    [excerpt, select] = useState(quote),
    [closed, show] = useState(false);
  const roots = data?.rows.filter((r) => !r.parent) || [];
  const target = roots.find((r) => r.id === thread);
  useEffect(() => {
    if (target?.closed) show(true);
  }, [target?.id]);
  useEffect(() => {
    if (thread && data)
      document
        .getElementById("thread-" + thread)
        ?.scrollIntoView({ block: "nearest" });
  }, [target?.id, closed]);
  if (!data) return <p>{error || ui("Загрузка…")}</p>;
  const writable = data.role !== "reader";
  const send = async (a, params) => {
    wait(true);
    try {
      await api(a, { id: doc.id, space: doc.space, rev: doc.rev, ...params });
      if (a === "comment") {
        write("");
        to(null);
        select("");
      }
      refresh();
    } finally {
      wait(false);
    }
  };
  function entry(r) {
    return (
      <div className="message" key={r.id}>
        <div className="line">
          <b>{r.name}</b>
          <small>
            {stamp(r.created)} · v{r.rev}
          </small>
        </div>
        {r.quote && <blockquote>{r.quote}</blockquote>}
        <p>{r.body}</p>
      </div>
    );
  }
  return (
    <div className="social">
      <div className="line">
        <b>{doc.v.title}</b>
        <span />
        <button
          aria-pressed={data.watching}
          disabled={busy}
          onClick={() => send("watch", { on: !data.watching })}
        >
          {data.watching ? <BellRing /> : <Bell />}
          {data.watching ? ui("Отписаться") : ui("Подписаться")}
        </button>
      </div>
      <div className="line">
        {[false, true].map((v) => (
          <button
            aria-pressed={closed === v}
            key={String(v)}
            onClick={() => {
              show(v);
              to(null);
            }}
          >
            {v ? ui("Закрытые") : ui("Открытые")} ·{" "}
            {roots.filter((r) => r.closed === v).length}
          </button>
        ))}
      </div>
      <div className="threads">
        {!roots.some((r) => r.closed === closed) && (
          <p>
            {closed
              ? ui("Нет закрытых обсуждений")
              : ui("Пока нет обсуждений. Можно выделить фрагмент документа и добавить комментарий.")}
          </p>
        )}
        {roots
          .filter((r) => r.closed === closed)
          .reverse()
          .map((r) => (
            <section
              id={"thread-" + r.id}
              className={thread === r.id ? "target" : ""}
              key={r.id}
            >
              {entry(r)}
              <div className="replies">
                {data.rows.filter((x) => x.parent === r.id).map(entry)}
              </div>
              {writable && (
                <div className="line">
                  {!closed && (
                    <button
                      onClick={() => {
                        to(r);
                        select("");
                        document.getElementById("comment-text")?.focus();
                      }}
                    >{ui("Ответить")} </button>
                  )}
                  <span />
                  <button
                    disabled={busy}
                    onClick={async () => {
                      await send("resolve", {
                        parent: r.id,
                        closed: !r.closed,
                      });
                      to(null);
                    }}
                  >
                    {closed ? ui("Открыть снова") : ui("Закрыть обсуждение")}
                  </button>
                </div>
              )}
            </section>
          ))}
      </div>
      {writable && !closed && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send("comment", { body: text, quote: excerpt, parent: reply?.id });
          }}
        >
          {(reply || excerpt) && (
            <blockquote>
              {reply
                ? (ui("Ответ ·") + " ") + reply.name + " · " + reply.body.slice(0, 110)
                : excerpt}
              <button
                type="button"
                onClick={() => {
                  to(null);
                  select("");
                }}
              >{ui("Убрать")} </button>
            </blockquote>
          )}
          <textarea
            id="comment-text"
            rows={3}
            placeholder={ui("Напишите комментарий…")}
            maxLength={4000}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <div className="line">
            <small>{ui("Для упоминания введите @логин")}</small>
            <span />
            <button disabled={!text.trim() || busy} className="primary">
              <Send />{ui("Отправить")} </button>
          </div>
        </form>
      )}
    </div>
  );
}
const samples = [
  [
    ui("Описание сервиса"),
    ui("сервис"),
    ui("## Назначение\n\n## Владелец и контакты\n\n## Окружения\n\n| Среда | Адрес | Версия |\n| --- | --- | --- |\n| PROD | | |\n| TEST | | |\n\n## Зависимости\n\n## Мониторинг и журналы\n\n## Развёртывание и откат"),
  ],
  [
    ui("Архитектурное решение"),
    "ADR",
    ui("## Статус\n\nПредложено\n\n## Контекст\n\n## Варианты решения\n\n## Выбранное решение\n\n## Последствия и риски"),
  ],
  [
    ui("Инструкция дежурного"),
    ui("эксплуатация"),
    ui("## Симптомы\n\n## Диагностика\n\n- [ ] Проверить доступность сервиса\n- [ ] Проверить журналы\n\n## Порядок восстановления\n\n1. \n\n## Критерии успеха\n\n## Эскалация"),
  ],
  [
    ui("Разбор инцидента"),
    ui("инцидент"),
    ui("## Влияние на пользователей\n\n## Хронология\n\n| Время | Событие |\n| --- | --- |\n| | |\n\n## Первопричина\n\n## Восстановление\n\n## Дальнейшие действия\n\n| Задача | Ответственный | Срок |\n| --- | --- | --- |\n| | | |"),
  ],
].map(([title, tags, md]) => ({ title, tags, md }));
export function Templates({ api, draft, space, apply, notice }) {
  const [items, list] = useState([]),
    [name, rename] = useState("");
  const reload = () => api("templates", { space: space.id }).then(list);
  useEffect(() => {
    reload();
  }, [space.id]);
  const owner = space.role === "owner";
  return (
    <div className="social">
      <small>{ui("Шаблон заменит текст и теги черновика. Папка и существующее название сохранятся.")} </small>
      {[
        [ui("Готовые шаблоны"), samples],
        [space.title, items],
      ].map(([title, rows], n) => (
        <div key={n}>
          <b>{title}</b>
          {!rows.length && <p>{ui("Здесь появятся общие шаблоны пространства.")}</p>}
          {rows.map((t) => (
            <div key={t.title} className="line">
              <button
                className="alertRow"
                onClick={() => {
                  if (
                    !draft.md.trim() ||
                    confirm(ui("Заменить текст и теги текущего черновика?"))
                  )
                    apply({
                      md: t.md,
                      tags: t.tags,
                      title: draft.title || t.title,
                      columnSizes: undefined,
                    });
                }}
              >
                <Files />
                <span>
                  <b>{t.title}</b>
                  <small>{t.tags}</small>
                </span>
                <ArrowRight />
              </button>
              {owner && t.id && (
                <button
                  title={ui("Удалить шаблон")}
                  onClick={async () => {
                    if (confirm(ui("Удалить шаблон для всего пространства?"))) {
                      await api("removeTemplate", {
                        space: space.id,
                        template: t.id,
                      });
                      await reload();
                    }
                  }}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
      {owner && (
        <form
          className="line"
          onSubmit={async (e) => {
            e.preventDefault();
            await api("template", {
              space: space.id,
              title: name,
              md: draft.md,
              tags: draft.tags || "",
            });
            rename("");
            await reload();
            notice(ui("Шаблон сохранён"));
          }}
        >
          <input
            maxLength={100}
            value={name}
            onChange={(e) => rename(e.target.value)}
            placeholder={ui("Название шаблона")}
          />
          <button
            className="primary"
            disabled={!draft.md.trim() || !name.trim()}
          >{ui("Сохранить из черновика")} </button>
        </form>
      )}
    </div>
  );
}
