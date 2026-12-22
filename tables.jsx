/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import { Expand, Shrink } from "lucide-react";
import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownAZ,
  ArrowUpZA,
  Pin,
  PinOff,
  FileSpreadsheet,
  ChevronsLeftRight,
  Undo2,
} from "lucide-react";
import "./tables.css";

const collator = new Intl.Collator("ru", {
  numeric: true,
  sensitivity: "base",
});
function num(v) {
  const s = v.replace(/[\s\u00a0]/g, "").replace(",", ".");
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}
export function sortTable(table, order) {
  const [head, ...rows] = table.rows;
  const k = order?.key;
  for (const th of head.cells)
    th.setAttribute(
      "aria-sort",
      th.cellIndex !== k
        ? "none"
        : order.dir === 1
          ? "ascending"
          : "descending",
    );
  const items = rows.map((row) => {
    const v = row.cells[k]?.textContent.trim() || "";
    return { row, v, n: num(v), pos: Number(row.dataset.original) };
  });
  const numeric = order && items.every((x) => !x.v || x.n !== null);
  items.sort((a, b) => {
    if (!order) return a.pos - b.pos;
    if (!a.v !== !b.v) return a.v ? -1 : 1;
    return (
      order.dir * (numeric ? a.n - b.n : collator.compare(a.v, b.v)) ||
      a.pos - b.pos
    );
  });
  const fragment = document.createDocumentFragment();
  items.forEach((x) => fragment.append(x.row));
  table.tBodies[0].append(fragment);
  table.parentElement.scrollTop = 0;
}
export function SortOptions({ value, col, change }) {
  return (
    <div className="sortOptions">
      <button
        className={value?.key === col && value.dir === 1 ? "active" : ""}
        onClick={() => change({ key: col, dir: 1 })}
      >
        <ArrowDownAZ />{ui("По возрастанию")} </button>
      <button
        className={value?.key === col && value.dir === -1 ? "active" : ""}
        onClick={() => change({ key: col, dir: -1 })}
      >
        <ArrowUpZA />{ui("По убыванию")} </button>
      {value && (
        <button onClick={() => change(null)}>
          <Undo2 />{ui("Исходный порядок")} </button>
      )}
    </div>
  );
}

const pref = (key, i) => "doclio:table:" + key + ":" + i;
function read(key, i) {
  try {
    return JSON.parse(localStorage.getItem(pref(key, i))) || {};
  } catch {
    return {};
  }
}
function write(key, i, changes) {
  try {
    localStorage.setItem(
      pref(key, i),
      JSON.stringify({ ...read(key, i), ...changes }),
    );
  } catch {}
}
function widthOf(t) {
  return Array.from(t.rows[0].cells, (c) =>
    Math.round(c.getBoundingClientRect().width),
  );
}
function applyWidths(t, widths) {
  const cols = t.querySelectorAll("col");
  if (widths?.length !== cols.length) return;
  t.style.tableLayout = "fixed";
  t.style.width = widths.reduce((a, b) => a + b, 0) + "px";
  cols.forEach((c, i) => (c.style.width = widths[i] + "px"));
}
function handle(table, cell, key, index) {
  const grip = document.createElement("span");
  grip.className = "grip";
  grip.title = ui("Потяните для изменения ширины");
  grip.setAttribute("role", "separator");
  grip.setAttribute("aria-orientation", "vertical");
  grip.onpointerdown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const initial = widthOf(table),
      start = e.clientX,
      k = cell.cellIndex;
    grip.setPointerCapture(e.pointerId);
    grip.classList.add("dragging");
    grip.onpointermove = (ev) => {
      const widths = [...initial];
      widths[k] = Math.max(92, Math.min(1600, initial[k] + ev.clientX - start));
      applyWidths(table, widths);
    };
    grip.onlostpointercapture = () => {
      grip.onpointermove = null;
      grip.classList.remove("dragging");
      write(key, index, { widths: widthOf(table) });
    };
  };
  grip.onclick = (e) => e.stopPropagation();
  cell.append(grip);
}
export function setupTable(table, i, key) {
  const wrapper = document.createElement("div"),
    scroll = document.createElement("div"),
    tools = document.createElement("div");
  wrapper.className = "sheet";
  scroll.className = "tableWrapper";
  tools.className = "sheetTools";
  table.before(wrapper);
  wrapper.append(tools, scroll);
  scroll.append(table);
  const [head, ...rows] = table.rows;
  if (!head) return;
  rows.forEach((r, k) => (r.dataset.original = k));
  if (!table.tHead) table.createTHead().append(head);
  if (!table.tBodies.length) table.createTBody();
  let group = table.querySelector("colgroup");
  if (!group) {
    group = document.createElement("colgroup");
    table.prepend(group);
  }
  while (group.children.length < head.cells.length)
    group.append(document.createElement("col"));
  const defaults = [table, ...group.children].map((el) => el.style.cssText);
  const { widths, pin = true } = read(key, i);
  scroll.classList.toggle("pinned", pin);
  for (const cell of head.cells) handle(table, cell, key, i);
  if (widths) applyWidths(table, widths);
  return {
    table,
    tools,
    pin,
    reset: () => {
      [table, ...group.children].forEach(
        (el, j) => (el.style.cssText = defaults[j]),
      );
      write(key, i, { widths: null });
    },
    setPin: (on) => {
      scroll.classList.toggle("pinned", on);
      write(key, i, { pin: on });
    },
  };
}

// Column widths are presentation preferences and are never serialized as Markdown.
export function restoreEditorWidths(ed, key) {
  const tr = ed.state.tr;
  let i = 0;
  ed.state.doc.descendants((node, pos) => {
    if (node.type.name !== "table") return;
    const widths = read(key, i++).widths;
    if (widths?.length === node.firstChild?.childCount) {
      node.forEach((row, r) =>
        row.forEach((cell, c, k) => {
          tr.setNodeMarkup(pos + 2 + r + c, undefined, {
            ...cell.attrs,
            colwidth: [widths[k]],
          });
        }),
      );
    }
    return false;
  });
  if (tr.docChanged)
    ed.view.dispatch(
      tr.setMeta("addToHistory", false).setMeta("preventUpdate", true),
    );
}
export function editorWidths(ed) {
  const sizes = [];
  ed.state.doc.descendants((node) => {
    if (node.type.name !== "table") return;
    const widths = [];
    node.firstChild?.forEach((cell) =>
      widths.push(cell.attrs.colwidth?.[0] || 0),
    );
    sizes.push(widths.some(Boolean) ? widths.map((v) => v || 150) : null);
    return false;
  });
  return sizes;
}
export function storeWidths(key, items) {
  items?.forEach((widths, i) => write(key, i, { widths }));
}

async function download(table, title, idx, pin, visible) {
  const data = Array.from(table.rows)
    .filter((r) => !visible || !r.hidden)
    .map((row) =>
      Array.from(row.cells, (c) => {
        const link = c.querySelector("a[href]");
        if (
          link &&
          /^(https?:|mailto:)/i.test(link.getAttribute("href")) &&
          link.textContent === c.textContent
        )
          return { text: c.innerText, hyperlink: link.getAttribute("href") };
        return c.innerText;
      }),
    );
  const sizes = widthOf(table);
  const Excel = (await import("exceljs")).default;
  const book = new Excel.Workbook();
  book.creator = "Doclio";
  const sheet = book.addWorksheet((ui("Таблица") + " ") + (idx + 1), {
    views: pin ? [{ state: "frozen", ySplit: 1 }] : [],
  });
  sheet.addRows(data);
  sizes.forEach(
    (w, i) =>
      (sheet.getColumn(i + 1).width = Math.max(
        10,
        Math.min(255, Math.round((w - 5) / 7)),
      )),
  );
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: data.length, column: sizes.length },
  };
  sheet.eachRow((row, n) => {
    row.height = n === 1 ? 28 : 22;
    row.eachCell((cell, c) => {
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: n === 1,
        color: { argb: n === 1 ? "FFFFFFFF" : "FF1B2740" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: n === 1 ? "FF174CDB" : n % 2 ? "FFF0F5FF" : "FFFFFFFF",
        },
      };
      cell.alignment = { vertical: "middle", wrapText: true };
      row.height = Math.max(
        row.height,
        Math.min(
          405,
          16 * Math.ceil((cell.text.length + 2) / sheet.getColumn(c).width),
        ),
      );
    });
  });
  const buf = await book.xlsx.writeBuffer();
  const link = document.createElement("a");
  link.download =
    title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 100) +
    (" " + ui("— таблица") + " ") +
    (idx + 1) +
    (visible ? (" " + ui("(выборка)")) : "") +
    ".xlsx";
  link.href = URL.createObjectURL(
    new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function TableTools({
  item,
  title,
  index,
  sort,
  clear,
  filtered,
  authorize,
}) {
  const [pin, setPin] = useState(item.pin),
    [pending, wait] = useState(false),
    [error, msg] = useState("");
  const [large, expand] = useState(false);
  React.useEffect(() => {
    if (!large) return;
    const sheet = item.tools.parentElement;
    sheet.classList.add("theatre");
    const close = (e) => {
      if (e.key === "Escape" && !document.querySelector(".filter"))
        expand(false);
    };
    document.addEventListener("keydown", close);
    return () => {
      sheet.classList.remove("theatre");
      document.removeEventListener("keydown", close);
    };
  }, [large, item]);
  async function save(visible) {
    wait(true);
    msg("");
    try {
      if (authorize)
        try {
          await authorize();
        } catch {
          return msg(ui("Документ изменён или доступ закрыт. Обновите страницу."));
        }
      await download(item.table, title, index, pin, visible);
    } catch {
      msg(ui("Не удалось сохранить XLSX. Повторите попытку."));
    } finally {
      wait(false);
    }
  }
  return createPortal(
    <>
      <button
        className={pin ? "active" : ""}
        onClick={() => {
          item.setPin(!pin);
          setPin(!pin);
        }}
        aria-pressed={pin}
        title={pin ? ui("Открепить шапку") : ui("Закрепить шапку")}
      >
        {pin ? <Pin /> : <PinOff />}{ui("Шапка")} </button>
      <button title={ui("Сбросить ширину колонок")} onClick={item.reset}>
        <ChevronsLeftRight />{ui("Автоширина")} </button>
      {sort && (
        <button onClick={clear} title={ui("Исходный порядок")}>
          <Undo2 />{ui("Сбросить сортировку")} </button>
      )}
      <span />
      {filtered && (
        <button
          disabled={pending}
          onClick={() => save(true)}
          title={ui("Скачать отфильтрованные строки")}
        >
          <FileSpreadsheet />{ui("Выборка XLSX")} </button>
      )}
      <button
        className="export"
        disabled={pending}
        onClick={() => save(false)}
        title={ui("Скачать всю таблицу в XLSX")}
      >
        <FileSpreadsheet />
        {pending
          ? ui("Подготовка…")
          : filtered
            ? ui("Вся таблица XLSX")
            : ui("Скачать XLSX")}
      </button>
      <button
        className="expandTable"
        aria-pressed={large}
        onClick={() => expand(!large)}
        title={large ? ui("Свернуть таблицу") : ui("Развернуть таблицу")}
      >
        {large ? <Shrink /> : <Expand />}
      </button>
      {error && <small role="alert">{error}</small>}
    </>,
    item.tools,
  );
}
