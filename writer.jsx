/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui, locale } from "./locale.mjs";
import React, { useState, useEffect, useRef } from "react";
import {
  WandSparkles,
  SpellCheck,
  FilePenLine,
  AlignLeft,
  Copy,
  RotateCcw,
  Check,
  Sparkles,
} from "lucide-react";
import "./writer.css";
import { AiMarkdown } from "./ai-markdown";
const actions = {
  improve: [ui("Улучшить текст"), WandSparkles],
  proof: [ui("Исправить ошибки"), SpellCheck],
  generate: [ui("Создать документацию"), FilePenLine],
  summary: [ui("Краткое содержание"), AlignLeft],
};

export function captureText(draft, raw, editor) {
  if (raw && raw.selectionEnd > raw.selectionStart) {
    const start = raw.selectionStart,
      end = raw.selectionEnd;
    return { text: draft.md.slice(start, end), start, end };
  }
  if (editor && !editor.isDestroyed) {
    let { from, to } = editor.state.selection;
    const dom = window.getSelection();
    if (
      dom?.rangeCount &&
      !dom.isCollapsed &&
      editor.view.dom.contains(dom.anchorNode) &&
      editor.view.dom.contains(dom.focusNode)
    ) {
      const range = dom.getRangeAt(0);
      from = editor.view.posAtDOM(range.startContainer, range.startOffset);
      to = editor.view.posAtDOM(range.endContainer, range.endOffset);
    }
    if (from < to) {
      const $from = editor.state.doc.resolve(from),
        $to = editor.state.doc.resolve(to);
      const text = editor.state.doc.textBetween(from, to, "\n");
      const simple =
        $from.sameParent($to) &&
        $from.parent.isTextblock &&
        $from.parent.type.name !== "codeBlock" &&
        editor.state.doc.slice(from, to).content.childCount === 1 &&
        editor.state.doc.slice(from, to).content.firstChild?.isText;
      return {
        text,
        from,
        to,
        plain: true,
        editor,
        original: editor.state.doc,
        simple,
      };
    }
  }
  return null;
}

export function Writer({ api, snapshot, apply, close }) {
  const { published, md, selection, title, page, space, rev } = snapshot;
  const [kind, choose] = useState(
    published ? "summary" : md.trim() ? "improve" : "generate",
  );
  const [prompt, instruct] = useState(""),
    [response, show] = useState(null),
    [busy, wait] = useState(false),
    [progress, report] = useState(""),
    [error, warn] = useState(""),
    [info, set] = useState(),
    [copied, mark] = useState(false);
  const cancel = useRef(),
    result = useRef();
  useEffect(() => {
    const controller = new AbortController();
    api("writerOptions", {}, controller.signal)
      .then(set)
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message);
      });
    return () => {
      controller.abort();
      cancel.current?.abort();
    };
  }, [api]);
  useEffect(() => {
    if (response) result.current?.scrollIntoView({ block: "nearest" });
  }, [response]);
  const engine = info?.[kind === "summary" ? "summary" : "edit"];
  const generate = kind === "generate",
    summary = kind === "summary";
  const source = published || generate ? "" : (selection?.text ?? md);
  const tooLong = source.length > (summary ? 48000 : 12000);
  const unsupported =
    selection?.plain && !selection.simple && !summary && !generate;
  function reset() {
    show(null);
    warn("");
    mark(false);
  }
  async function run() {
    const controller = new AbortController();
    cancel.current = controller;
    report("");
    wait(true);
    reset();
    try {
      const answer = await api(
        "writer",
        {
          published,
          stream: published,
          page,
          space,
          rev,
          kind,
          text: source,
          plain: selection?.plain === true,
          prompt: generate ? prompt : "",
          revision: info.revision,
        },
        controller.signal,
        published ? report : undefined,
      );
      if (!controller.signal.aborted) show(answer);
    } catch (e) {
      if (!controller.signal.aborted) warn(e.message);
    } finally {
      wait(false);
    }
  }
  const unchanged = !generate && !summary && response?.result === source.trim();
  return (
    <div className="writer">
      {!published && (
        <div className="writerModes">
          {Object.entries(actions).map(([key, [name, Symbol]]) => (
            <button
              key={key}
              aria-pressed={kind === key}
              disabled={busy}
              onClick={() => {
                choose(key);
                reset();
              }}
            >
              <Symbol size={17} />
              {name}
            </button>
          ))}
        </div>
      )}
      {generate ? (
        <label>{ui("Какую документацию подготовить?")} <textarea
            autoFocus
            rows={4}
            maxLength={2000}
            disabled={busy}
            placeholder={ui("Например, инструкция по развёртыванию сервиса в Docker Compose с проверкой и откатом")}
            value={prompt}
            onChange={(e) => {
              instruct(e.target.value);
              reset();
            }}
          />
        </label>
      ) : (
        <div className="writerSource">
          <strong>
            {published
              ? title + " · v" + rev
              : selection
                ? ui("Выделенный фрагмент")
                : ui("Весь черновик")}
          </strong>
          {!published && (
            <small>{source.length.toLocaleString(locale)} {ui("симв.")}</small>
          )}
        </div>
      )}
      {info && !engine ? (
        <p role="alert">{ui("Для этой задачи нужна модель «")}{summary ? ui("Резюме") : ui("Редактирование")}{ui("». Администратор может подключить её в настройках Doclio AI и разрешить обработку базы.")} </p>
      ) : (
        engine && (
          <p className="writerNotice">
            {engine.zone === "cloud" ? ui("Внешний API") : ui("Локальная сеть")} ·{" "}
            {engine.name} · {engine.model}
            <br />
            {generate
              ? ui("Модель получит только ваше задание.")
              : published
                ? ui("Пересказ охватит всю публикацию. Длинные документы обрабатываются по частям.")
                : selection
                  ? ui("Модель получит только выделенный текст.")
                  : ui("Модель получит весь текст черновика.")}
          </p>
        )
      )}
      {tooLong && (
        <p role="alert">{ui("Слишком большой объём. Выделите до")} {summary ? "48 000" : "12 000"}{" "}{ui("символов.")} </p>
      )}
      {unsupported && (
        <p role="alert">{ui("Выделение содержит несколько блоков или разное форматирование. Для замены перейдите в Markdown или выделите текст одного формата.")} </p>
      )}
      {!generate && !published && !source.trim() && (
        <p>{ui("Добавьте текст или выберите «Создать документацию».")}</p>
      )}
      {busy ? (
        <div className="writerButtons">
          <span role="status">
            {progress ||
              (published ? ui("Читаю публикацию…") : ui("Готовлю предложение…"))}
          </span>
          <button onClick={() => cancel.current.abort()}>{ui("Остановить")}</button>
        </div>
      ) : (
        <div className="writerButtons">
          <button
            className={response ? "" : "primary"}
            disabled={
              !engine ||
              tooLong ||
              unsupported ||
              (generate ? !prompt.trim() : !published && !source.trim())
            }
            onClick={run}
          >
            {response ? <RotateCcw /> : <Sparkles />}
            {response
              ? ui("Попробовать ещё")
              : summary
                ? ui("Составить резюме")
                : generate
                  ? ui("Сгенерировать")
                  : ui("Предложить правки")}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {response && (
        <div ref={result}>
          {!summary && !generate && (
            <details>
              <summary>{ui("Исходный текст")}</summary>
              <pre>{source}</pre>
            </details>
          )}
          <h3>
            {summary
              ? ui("Краткое содержание")
              : unchanged
                ? ui("Изменений нет")
                : ui("Предложение")}
          </h3>
          {summary ? (
            <AiMarkdown className="writerResult" text={response.result} />
          ) : (
            <pre className="writerResult">{response.result}</pre>
          )}
          <p>
            {response.warning ||
              ui("Сверьте факты, команды и числовые значения с оригиналом.")}
          </p>
          <div className="writerButtons">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(response.result);
                  mark(true);
                } catch {
                  warn(ui("Скопируйте текст выделением."));
                }
              }}
            >
              <Copy />
              {copied ? ui("Скопировано") : ui("Копировать")}
            </button>
            {!published && !response.warning && !unchanged && (
              <button
                className="primary"
                onClick={() => {
                  try {
                    apply(response.result, kind);
                    close();
                  } catch (e) {
                    warn(e.message);
                  }
                }}
              >
                <Check />
                {summary
                  ? ui("Добавить в начало")
                  : generate
                    ? md.trim()
                      ? ui("Добавить в конец")
                      : ui("Вставить в черновик")
                    : selection
                      ? ui("Заменить выделение")
                      : ui("Применить к черновику")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
