/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import Papa from "papaparse";
import Excel from "exceljs";
import mammoth from "mammoth";
import WordExtractor from "word-extractor";
import Turndown from "turndown";
import gfm from "turndown-plugin-gfm";
const clean = (x) => x?.md ?? escaped(x);
const escaped = (x) =>
  String(x ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/([\\|*_~\x60\[\]<>])/g, "\\$1")
    .trim();
function table(rows) {
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  if (!width || rows.length * width > 25000 || width > 150)
    throw Error("Допустимо до 25 000 ячеек и 150 столбцов.");
  const lines = rows.map(
    (r) =>
      "| " +
      Array.from({ length: width }, (_, i) => clean(r[i])).join(" | ") +
      " |",
  );
  lines.splice(1, 0, "|" + " --- |".repeat(width));
  return lines.join("\n");
}
function excelValue(cell, info) {
  const formula = cell.type === Excel.ValueType.Formula;
  const v = formula ? cell.result : cell.value;
  const where = cell.worksheet.name + "!" + cell.address;
  const warn = (message) => {
    const warnings = (info.warnings ??= []);
    if (warnings.length < 100) warnings.push(where + " — " + message);
    else if (warnings.length === 100)
      warnings.push("Показаны первые 100 преобразований.");
  };
  if (formula && v == null)
    throw Error("Пересчитайте формулу в " + where + " и сохраните книгу.");
  if (formula) warn("вместо формулы сохранён её результат");
  if (v instanceof Date) {
    const iso = v.toISOString();
    const timed =
      iso.slice(11) !== "00:00:00.000Z" || /[hs]/i.test(cell.numFmt || "");
    return timed
      ? iso.slice(0, 10) + " " + iso.slice(11, iso.endsWith(".000Z") ? 19 : 23)
      : iso.slice(0, 10);
  }
  const fmt = cell.numFmt || "General";
  if (typeof v === "number") {
    if (/^0{2,}$/.test(fmt) && Number.isSafeInteger(v))
      return (v < 0 ? "-" : "") + String(Math.abs(v)).padStart(fmt.length, "0");
    if (/^0(?:\.0{1,12})?%$/.test(fmt)) {
      const n = fmt.includes(".") ? fmt.length - 3 : 0;
      const percent = (v * 100).toFixed(n);
      if (Math.abs(Number(percent) - v * 100) < 1e-10) return percent + "%";
    }
    if (!/^(General|0)$/i.test(fmt))
      warn("сохранено исходное число без формата " + fmt.slice(0, 50));
  }
  const value = formula ? String(v.error ?? v) : cell.text;
  if (/[\r\n]/.test(value)) warn("перенос строки заменён пробелом");
  if (v?.hyperlink) {
    try {
      const url = new URL(v.hyperlink);
      if (["https:", "http:", "mailto:"].includes(url.protocol)) {
        const href = url.href.replace(
          /[()|\\]/g,
          (c) => "%" + c.charCodeAt(0).toString(16),
        );
        return { md: "[" + escaped(value || href) + "](" + href + ")" };
      }
    } catch {}
    warn("сохранена только подпись ссылки");
  }
  return value;
}

// Keep full-width captions above the Markdown table and carry merged labels
// down their column so filtering returns every row of a group.
function sheetMarkdown(sheet, width, info) {
  const rows = [];
  const values = new Map();
  const render = (c) => {
    if (!values.has(c)) values.set(c, excelValue(c, info));
    return values.get(c);
  };
  let merged = false;
  sheet.eachRow({ includeEmpty: true }, (r) => {
    rows.push(
      Array.from({ length: width }, (_, i) => {
        const cell = r.getCell(i + 1);
        if (cell.isMerged) merged = true;
        return cell.master;
      }),
    );
  });
  if (!merged) return table(rows.map((row) => row.map(render)));
  info.hasMerges = true;
  const captions = [];
  let first = 0;
  while (first < rows.length - 1) {
    const row = rows[first];
    if (row.every((c) => c.value == null)) {
      first++;
      continue;
    }
    if (width < 2 || !row.every((c) => c === row[0])) break;
    const value = clean(render(row[0]));
    if (value) captions.push("**" + value + "**");
    do {
      first++;
    } while (first < rows.length && rows[first][0] === row[0]);
  }
  if (first >= rows.length) return captions.join("\n\n");
  const header = rows[first];
  let depth = 1;
  while (
    first + depth < rows.length - 1 &&
    header.some((c, j) => rows[first + depth][j] === c)
  )
    depth++;
  const names = header.map((cell, j) => {
    const path = rows
      .slice(first, first + depth)
      .map((r) => clean(render(r[j])))
      .filter(Boolean);
    return { md: [...new Set(path)].join(" / ") };
  });
  const body = rows
    .slice(first + depth)
    .map((row) =>
      row.map((cell, j) => (cell.col === j + 1 ? render(cell) : "")),
    );
  return [...captions, table([names, ...body])].join("\n\n");
}
export async function convert(ext, buffer, info = {}) {
  if (ext === "csv") {
    let text;
    try {
      text = new TextDecoder("utf8", { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder("windows-1251").decode(buffer);
    }
    const result = Papa.parse(text, {
      skipEmptyLines: "greedy",
      delimitersToGuess: [",", ";", "\t", "|"],
    });
    if (result.errors.some((e) => e.type === "Quotes"))
      throw Error("Проверьте кавычки в CSV.");
    return table(result.data);
  }
  if (ext === "xlsx") {
    let book = new Excel.Workbook(),
      sections = [],
      cells = 0;
    await book.xlsx.load(buffer);
    for (const sheet of book.worksheets) {
      if (sheet.state !== "visible") {
        (info.warnings ??= []).push(
          "Пропущен скрытый лист «" + sheet.name + "»",
        );
        continue;
      }
      if (!sheet.actualRowCount) continue;
      const width = sheet.columnCount;
      cells += width * sheet.rowCount;
      if (cells > 25000 || width > 150)
        throw Error(
          "Для прототипа выберите книгу до 25 000 ячеек и 150 столбцов.",
        );
      sections.push(
        "## " + clean(sheet.name) + "\n\n" + sheetMarkdown(sheet, width, info),
      );
    }
    return sections.join("\n\n");
  }
  if (ext === "docx") {
    let html = (
      await mammoth.convertToHtml(
        { buffer },
        { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
      )
    ).value;
    const md = new Turndown({ headingStyle: "atx" });
    md.use(gfm.gfm);
    md.remove(["img", "script", "style"]);
    return md.turndown(
      html.replace(
        /<table><tr>([\s\S]*?)<\/tr>/g,
        (_, row) => "<table><tr>" + row.replace(/<(\/?)td/g, "<$1th") + "</tr>",
      ),
    );
  }
  if (ext === "doc")
    return (await new WordExtractor().extract(buffer))
      .getBody()
      .replace(/\r\n?|\n/g, "\n\n");
  throw Error("Неизвестный формат");
}
