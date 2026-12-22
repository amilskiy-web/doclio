/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import Papa from "papaparse";
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { LinkPicker } from "./workflow";
import { Network, Files } from "lucide-react";
import { diagrams } from "./diagrams";
import {
  setupTable,
  sortTable,
  restoreEditorWidths,
  editorWidths,
  SortOptions,
  TableTools,
} from "./tables";
import React, { useState, useEffect, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import {
  ArrowUp,
  ArrowDown,
  Undo,
  Redo,
  Bold,
  Italic,
  Strikethrough,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  ListChecks,
  Code,
  SquareCode,
  Link,
  Quote,
  Table2,
  Paperclip,
  Plus,
  X,
  Filter,
  ClipboardPaste,
} from "lucide-react";
const extensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  TaskList,
  TaskItem,
  Image,
  TableKit.configure({
    table: { resizable: true, cellMinWidth: 92, handleWidth: 6 },
  }),
  Markdown,
];
export function Icon({ icon: I, label, onClick, active, children }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={active ? "active" : ""}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <I />
      {children}
    </button>
  );
}
export function Article({
  editorRef,
  assist,
  displayedTitle,
  page,
  editing,
  onChange,
  upload,
  layoutKey,
  authorize,
  docs = [],
}) {
  const [picker, pick] = useState(false);
  const [tables, register] = useState([]),
    [sorts, order] = useState({});
  function changeSort(i, s) {
    sortTable(tables[i].table, s);
    order({ ...sorts, [i]: s });
    pop(null);
  }
  const [tick, refresh] = useState(0),
    [open, pop] = useState(null),
    [filters, set] = useState({}),
    [menu, show] = useState(false),
    [excel, put] = useState(null);
  const view = useRef(),
    root = useRef(),
    file = useRef();
  useEffect(() => {
    const dismiss = (e) => {
      if (e.key === "Escape") {
        if (open || menu || excel !== null) e.stopImmediatePropagation();
        pop(null);
        show(false);
        put(null);
      }
    };
    const outside = (e) => {
      if (!e.target.closest(".toolbar")) show(false);
    };
    document.addEventListener("keydown", dismiss, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", dismiss, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, menu, excel]);
  const [cellWarning, warnCell] = useState("");
  const guard = React.useMemo(
    () =>
      Extension.create({
        name: "plainTableCells",
        addProseMirrorPlugins() {
          return [
            new Plugin({
              filterTransaction(tr) {
                if (!tr.docChanged) return true;
                let issue = "";
                tr.doc.descendants((table) => {
                  if (issue) return false;
                  if (table.type.name !== "table") return;
                  table.forEach((row, _, r) =>
                    row.forEach((cell, __, c) => {
                      if (issue) return;
                      const { colspan, rowspan } = cell.attrs;
                      if (
                        colspan !== 1 ||
                        rowspan !== 1 ||
                        cell.childCount !== 1 ||
                        cell.firstChild.type.name !== "paragraph" ||
                        cell.firstChild.content.content.some(
                          (n) => n.type.name === "hardBreak",
                        )
                      )
                        issue =
                          (ui("Строка") + " ") +
                          (r + 1) +
                          (ui(", столбец") + " ") +
                          (c + 1) +
                          ui(". В ячейке разрешён один абзац без переносов и объединений. Для перехода нажмите Tab.");
                    }),
                  );
                  return false;
                });
                queueMicrotask(() => warnCell(issue));
                return !issue;
              },
            }),
          ];
        },
      }),
    [],
  );
  const ed = useEditor({
    extensions: editing ? [...extensions, guard] : extensions,
    editable: editing,
    content: page.md,
    contentType: "markdown",
    onUpdate: ({ editor }) => {
      if (editing) onChange(editor.getMarkdown(), editorWidths(editor));
      refresh((x) => x + 1);
    },
    onSelectionUpdate: () => refresh((x) => x + 1),
    editorProps: {
      handleKeyDown(view, e) {
        if (
          editing &&
          e.key === "/" &&
          view.state.selection.$from.parent.content.size === 0
        ) {
          show(true);
          return true;
        }
        if (e.key === "Escape") show(false);
        return false;
      },
    },
  });
  useEffect(() => {
    if (editorRef) {
      editorRef.current = ed;
      return () => {
        editorRef.current = null;
      };
    }
  }, [editorRef, ed]);
  useEffect(() => {
    if (ed && editing && layoutKey) restoreEditorWidths(ed, layoutKey);
  }, [ed, editing, layoutKey]);
  useEffect(() => {
    if (!ed || editing) return;
    if (!view.current.firstChild) {
      view.current.innerHTML = ed.getHTML();
      // The published page already renders its title outside the read-only body.
      const first = view.current.firstElementChild;
      const normalized = (text) =>
        text.trim().replace(/\s+/gu, " ").normalize();
      if (
        displayedTitle &&
        first?.tagName === "H1" &&
        !first.querySelector("a, img, br") &&
        normalized(first.textContent) === normalized(displayedTitle)
      )
        first.remove();
      diagrams(view.current);
      for (const a of view.current.querySelectorAll('a[href^="#"]')) {
        a.removeAttribute("target");
      }
      register(
        Array.from(view.current.querySelectorAll("table"), (t, i) =>
          setupTable(t, i, layoutKey),
        ),
      );
    }
    const tables = root.current.querySelectorAll("table");
    tables.forEach((t, i) => {
      const [head, ...rows] = Array.from(t.rows);
      if (!head) return;
      const rules = Object.entries(filters[i] || {}).filter(
        ([k, f]) => f.q || f.vals.length,
      );
      let count = 0;
      for (const r of rows) {
        r.hidden = !rules.every(([k, f]) => {
          const v = r.cells[k]?.textContent.trim() || "";
          return (
            (!f.vals.length || f.vals.includes(v)) &&
            v.toLowerCase().includes(f.q.toLowerCase())
          );
        });
        if (!r.hidden) count++;
        for (const cell of r.cells) {
          let val = cell.textContent.trim();
          cell.dataset.tone =
            {
              Работает: "green",
              Остановлен: "gray",
              Обновление: "orange",
              PROD: "blue",
              DEV: "violet",
              TEST: "amber",
            }[val] || "";
        }
      }
      Array.from(head.cells).forEach((cell, k) => {
        cell.title = ui("Сортировка и фильтр");
        cell.tabIndex = 0;
        cell.classList.toggle(
          "filtered",
          rules.some(([key]) => +key === k),
        );
        cell.onclick = (e) => {
          let box = cell.getBoundingClientRect();
          pop({
            i,
            k,
            name: cell.textContent,
            left: Math.max(8, Math.min(box.left, innerWidth - 290)),
            top: Math.max(8, Math.min(box.bottom + 5, innerHeight - 515)),
            values: [
              ...new Set(rows.map((r) => r.cells[k]?.textContent.trim() || "")),
            ],
          });
        };
        cell.onkeydown = (e) => {
          if (e.key === "Enter") cell.click();
        };
      });
      let bar = t.closest(".sheet").querySelector(".count");
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "count";
        t.closest(".sheet").append(bar);
      }
      bar.textContent = (ui("Строки") + "  ") + count + (" " + ui("из") + " ") + rows.length;
      if (rules.length) {
        let btn = document.createElement("button");
        btn.textContent = (ui("Сбросить фильтры ·") + " ") + rules.length;
        btn.onclick = () => set({ ...filters, [i]: {} });
        bar.append(btn);
      }
    });
  }, [ed, editing, filters, page]);
  if (!ed) return null;
  const f = (open && filters[open.i]?.[open.k]) || { q: "", vals: [] };
  function apply(value) {
    set({ ...filters, [open.i]: { ...filters[open.i], [open.k]: value } });
  }
  function run(method, ...params) {
    ed.chain()
      .focus()
      [method](...params)
      .run();
    show(false);
  }
  function table() {
    run("insertTable", { rows: 4, cols: 3, withHeaderRow: true });
  }
  function paste(txt) {
    if (!txt) return;
    const { data: rows, errors } = Papa.parse(txt.replace(/\r?\n$/, ""), {
      delimiter: txt.includes("\t") ? "\t" : ";",
    });
    if (errors.length) return warnCell(ui("Проверьте кавычки в диапазоне."));
    const cols = rows.reduce((n, r) => Math.max(n, r.length), 0);
    if (!cols || cols > 150 || rows.length * cols > 25000)
      return warnCell(ui("Допустимо до 25 000 ячеек и 150 столбцов."));
    for (const [i, row] of rows.entries()) {
      const j = row.findIndex((x) => /[\r\n]/.test(x));
      if (j !== -1)
        return warnCell(
          (ui("Строка") + " ") +
            (i + 1) +
            (ui(", столбец") + " ") +
            (j + 1) +
            ui(". Уберите перенос внутри ячейки."),
        );
    }
    put(null);
    run("insertContent", {
      type: "table",
      content: rows.map((r, i) => ({
        type: "tableRow",
        content: Array.from({ length: cols }, (_, j) => ({
          type: i ? "tableCell" : "tableHeader",
          content: [
            {
              type: "paragraph",
              content: r[j] ? [{ type: "text", text: r[j] }] : [],
            },
          ],
        })),
      })),
    });
  }
  const pressed = (cmd, opt) => {
    if (typeof cmd !== "string" || !cmd.startsWith("toggle")) return false;
    const name = cmd[6].toLowerCase() + cmd.slice(7);
    return ed.isActive(name, opt || {});
  };
  function moveBlock(direction) {
    const { doc, selection, tr } = ed.state;
    const index = selection.$from.index(0),
      other = index + direction;
    if (other < 0 || other >= doc.childCount || index >= doc.childCount) return;
    const here = doc.child(index),
      next = doc.child(other);
    const start = selection.$from.depth
      ? selection.$from.before(1)
      : selection.from;
    const pos = direction < 0 ? start - next.nodeSize : start;
    tr.replaceWith(
      pos,
      pos + here.nodeSize + next.nodeSize,
      direction < 0 ? [here, next] : [next, here],
    );
    tr.setSelection(
      selection.constructor.near(
        tr.doc.resolve(selection.from + direction * next.nodeSize),
      ),
    );
    ed.view.dispatch(tr.scrollIntoView());
    ed.view.focus();
  }
  const tools = [
    [Undo, ui("Отменить"), "undo"],
    [Redo, ui("Повторить"), "redo"],
    [Heading1, ui("Заголовок 1"), "toggleHeading", { level: 1 }],
    [Heading2, ui("Заголовок 2"), "toggleHeading", { level: 2 }],
    [Bold, ui("Жирный"), "toggleBold"],
    [Italic, ui("Курсив"), "toggleItalic"],
    [Strikethrough, ui("Зачёркнутый"), "toggleStrike"],
    [List, ui("Список"), "toggleBulletList"],
    [ListOrdered, ui("Нумерация"), "toggleOrderedList"],
    [ListChecks, ui("Задачи"), "toggleTaskList"],
    [Quote, ui("Цитата"), "toggleBlockquote"],
    [Code, ui("Код"), "toggleCode"],
    [SquareCode, ui("Блок кода"), "toggleCodeBlock"],
    [
      Link,
      ui("Ссылка"),
      () => {
        const href = prompt("URL", ed.getAttributes("link").href || "https://");
        if (href) run("setLink", { href });
        else if (href === "") run("unsetLink");
      },
    ],
    [Table2, ui("Вставить таблицу"), table],
    [ClipboardPaste, ui("Таблица из Excel"), () => put("")],
    [Paperclip, ui("Вложение"), () => file.current.click()],
    [Files, ui("Ссылка на документ"), () => pick(true)],
    [
      Network,
      ui("Диаграмма Mermaid"),
      () =>
        run("insertContent", {
          type: "codeBlock",
          attrs: { language: "mermaid" },
          content: [
            {
              type: "text",
              text: ui("flowchart LR\n    A[Клиент] --> B[Сервис]\n    B --> C[(База данных)]"),
            },
          ],
        }),
    ],
  ];
  return (
    <div ref={root} className={editing ? "writing" : "reading"}>
      {editing && (
        <div className="toolbar" role="toolbar" aria-label={ui("Форматирование")}>
          <input
            hidden
            ref={file}
            type="file"
            onChange={async (e) => {
              let a = e.target.files[0];
              if (!a) return;
              let url = await upload(a);
              if (url)
                run(
                  "insertContent",
                  /^image\/(png|jpeg|webp|gif)$/.test(a.type)
                    ? { type: "image", attrs: { src: url, alt: a.name } }
                    : {
                        type: "text",
                        text: a.name,
                        marks: [{ type: "link", attrs: { href: url } }],
                      },
                );
              e.target.value = "";
            }}
          />
          <Icon
            icon={Plus}
            label={ui("Блоки")}
            active={menu}
            onClick={() => show(!menu)}
          />
          {tools.map(([I, label, cmd, opt]) => (
            <Icon
              key={label}
              active={pressed(cmd, opt)}
              icon={I}
              label={label}
              onClick={() =>
                typeof cmd === "function" ? cmd() : run(cmd, opt)
              }
            />
          ))}
          <Icon
            icon={ArrowUp}
            label={ui("Переместить блок вверх")}
            onClick={() => moveBlock(-1)}
          />
          <Icon
            icon={ArrowDown}
            label={ui("Переместить блок вниз")}
            onClick={() => moveBlock(1)}
          />
          {menu && (
            <div className="popup blocks">
              {tools.slice(2).map(([I, l, c, o]) => (
                <button
                  key={l}
                  onClick={() => {
                    show(false);
                    typeof c === "function" ? c() : run(c, o);
                  }}
                >
                  <I />
                  {l}
                </button>
              ))}
            </div>
          )}
          {ed.isActive("table") && (
            <div className="rowtools">
              {[
                [ui("+ Строка"), "addRowAfter"],
                [ui("+ Столбец"), "addColumnAfter"],
                [ui("Удалить строку"), "deleteRow"],
                [ui("Удалить столбец"), "deleteColumn"],
                [ui("Удалить таблицу"), "deleteTable"],
              ].map(([l, c]) => (
                <button
                  key={c}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (c.startsWith("delete") && !confirm(l + "?")) return;
                    run(c);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {editing && (
        <BubbleMenu editor={ed} options={{ placement: "top", offset: 8 }}>
          <div className="floatFormat">
            {assist && (
              <button
                type="button"
                className="writerLaunch"
                onMouseDown={(e) => e.preventDefault()}
                onClick={assist}
                title={ui("AI по выделению")}
              >
                AI
              </button>
            )}
            {tools
              .filter((_, i) => [4, 5, 6, 11, 13].includes(i))
              .map(([I, label, cmd, opt]) => (
                <Icon
                  key={label}
                  icon={I}
                  active={pressed(cmd, opt)}
                  label={label}
                  onClick={() =>
                    typeof cmd === "function" ? cmd() : run(cmd, opt)
                  }
                />
              ))}
          </div>
        </BubbleMenu>
      )}
      {picker && (
        <LinkPicker
          docs={docs}
          close={() => pick(false)}
          onPick={(d) => {
            pick(false);
            run("insertContent", {
              type: "text",
              text: d.v.title,
              marks: [{ type: "link", attrs: { href: "#" + d.id } }],
            });
          }}
        />
      )}
      {excel !== null && (
        <div className="veil">
          <div className="dialog">
            <h2>{ui("Таблица из Excel")}</h2>
            <p>{ui("Вставьте диапазон ячеек вместе с заголовками. Поддерживаются табуляция и точка с запятой.")} </p>
            <textarea
              autoFocus
              rows={8}
              style={{ width: "100%" }}
              value={excel}
              onChange={(e) => {
                warnCell("");
                put(e.target.value);
              }}
            />
            {cellWarning && (
              <div className="cellWarning" role="alert">
                {cellWarning}
              </div>
            )}
            <div className="line">
              <button onClick={() => put(null)}>{ui("Отмена")}</button>
              <button
                className="primary"
                disabled={!excel.trim()}
                onClick={() => paste(excel)}
              >{ui("Вставить")} </button>
            </div>
          </div>
        </div>
      )}
      {editing ? (
        <>
          {excel === null && cellWarning && (
            <div className="cellWarning" role="alert">
              {cellWarning}
            </div>
          )}
          <EditorContent editor={ed} />
        </>
      ) : (
        <div className="tiptap" ref={view} />
      )}
      {tables.map(
        (item, i) =>
          item && (
            <TableTools
              key={i}
              item={item}
              index={i}
              title={page.title}
              authorize={authorize}
              sort={sorts[i]}
              clear={() => changeSort(i, null)}
              filtered={Object.values(filters[i] || {}).some(
                (f) => f.q || f.vals.length,
              )}
            />
          ),
      )}
      {open && (
        <div className="veil clear" onClick={() => pop(null)}>
          <div
            className="popup filter"
            style={{ top: open.top, left: open.left }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="line">
              <Filter />
              <b>{open.name}</b>
              <span />
              <Icon label={ui("Закрыть")} icon={X} onClick={() => pop(null)} />
            </div>
            <SortOptions
              col={open.k}
              value={sorts[open.i]}
              change={(s) => changeSort(open.i, s)}
            />
            <input
              autoFocus
              placeholder={ui("Содержит…")}
              value={f.q}
              onChange={(e) => apply({ ...f, q: e.target.value })}
            />
            <div className="values">
              {open.values.map((v) => (
                <label key={v}>
                  <input
                    type="checkbox"
                    checked={f.vals.includes(v)}
                    onChange={(e) =>
                      apply({
                        ...f,
                        vals: e.target.checked
                          ? [...f.vals, v]
                          : f.vals.filter((x) => x !== v),
                      })
                    }
                  />
                  {v || ui("Пустые")}
                </label>
              ))}
            </div>
            <div className="line">
              <button onClick={() => apply({ q: "", vals: [] })}>{ui("Сбросить")} </button>
              <span />
              <button className="primary" onClick={() => pop(null)}>{ui("Готово")} </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
