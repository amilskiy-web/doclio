/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import React, { useState } from "react";
import { Calculator, ChevronRight, X } from "lucide-react";
const names = {
  count: ui("Количество строк"),
  sum: ui("Сумма"),
  avg: ui("Среднее"),
  min: ui("Минимум"),
  max: ui("Максимум"),
};
const operators = {
  "=": ui("равно"),
  "!=": ui("не равно"),
  ">": ">",
  ">=": "≥",
  "<": "<",
  "<=": "≤",
  contains: ui("содержит"),
};
export function Calculation({ turn: t, busy, run }) {
  const [p, set] = useState(
    t.plan || { op: "count", column: null, group: null, filters: [] },
  );
  const [expanded, expand] = useState(!t.stats);
  if (t.choices)
    return (
      <div className="calcPick">
        {t.choices.map((c) => (
          <button
            disabled={busy}
            key={c.id + "-" + c.index}
            onClick={() => run({ id: c.id, rev: c.rev, index: c.index })}
          >
            <span>
              {c.title} · v{c.rev}
              <small>
                {[
                  c.location,
                  c.folder,
                  c.section,
                  (ui("Таблица") + " ") + (c.index + 1),
                  (ui("Строк —") + " ") + c.count,
                ]
                  .filter(Boolean)
                  .join(" / ")}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    );
  if (!t.table) return null;
  const { columns, stats, plan } = t;
  const change = (patch) => set({ ...p, ...patch });
  const modify = (i, patch) =>
    change({
      filters: p.filters.map((f, j) => (i === j ? { ...f, ...patch } : f)),
    });
  const options = columns.map((v, i) => (
    <option value={i} key={i}>
      {i + 1}. {v}
    </option>
  ));
  const label = (i) => i + 1 + ". " + columns[i];
  return (
    <div className="calcBox">
      {stats && (
        <>
          <strong>
            <Calculator size={16} /> {names[plan.op]}
            {plan.column !== null ? " · " + label(plan.column) : ""}
          </strong>
          <small>
            {plan.filters.length
              ? plan.filters
                  .map(
                    (f) =>
                      label(f.column) +
                      " " +
                      operators[f.op] +
                      " «" +
                      f.value +
                      "»",
                  )
                  .join((" " + ui("и") + " "))
              : ui("Без фильтров")}
          </small>
          {plan.group === null ? (
            <b className="calcNumber">{stats.values[0].value}</b>
          ) : (
            <>
              <small>{ui("Группировка по столбцу «")}{label(plan.group)}»</small>
              <div className="calcGroups">
                {stats.values.map((g, i) => (
                  <div key={i}>
                    <span>
                      {g.key || ui("(пусто)")}
                      <small>{ui("Строк —")} {g.rows}</small>
                    </span>
                    <b>{g.value}</b>
                  </div>
                ))}
                {!stats.matched && ui("Нет подходящих строк")}
              </div>
            </>
          )}
          <small>{ui("Подошло строк —")} {stats.matched} {ui("из")} {stats.total}
            {stats.blank ? (" " + ui("· Пропущено пустых значений —") + " ") + stats.blank : ""}
          </small>
        </>
      )}
      {stats && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? ui("Скрыть условия") : ui("Изменить условия")}
        </button>
      )}
      {expanded && (
        <fieldset disabled={busy}>
          <label>{ui("Операция")} <select
              value={p.op}
              onChange={(e) =>
                change({
                  op: e.target.value,
                  column: e.target.value === "count" ? null : (p.column ?? 0),
                })
              }
            >
              {Object.entries(names).map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {p.op !== "count" && (
            <label>{ui("Столбец")} <select
                value={p.column}
                onChange={(e) => change({ column: +e.target.value })}
              >
                {options}
              </select>
            </label>
          )}
          <label>{ui("Группировка")} <select
              value={p.group ?? ""}
              onChange={(e) =>
                change({
                  group: e.target.value === "" ? null : +e.target.value,
                })
              }
            >
              <option value="">{ui("Без группировки")}</option>
              {options}
            </select>
          </label>
          {p.filters.map((f, i) => (
            <div key={i} className="calcRule">
              <select
                aria-label={ui("Столбец фильтра")}
                value={f.column}
                onChange={(e) => modify(i, { column: +e.target.value })}
              >
                {options}
              </select>
              <select
                aria-label={ui("Условие")}
                value={f.op}
                onChange={(e) => modify(i, { op: e.target.value })}
              >
                {Object.entries(operators).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                aria-label={ui("Значение")}
                maxLength={160}
                placeholder={ui("Значение")}
                value={f.value}
                onChange={(e) => modify(i, { value: e.target.value })}
              />
              <button
                aria-label={ui("Удалить условие")}
                onClick={() =>
                  change({ filters: p.filters.filter((_, j) => j !== i) })
                }
              >
                <X size={13} />
              </button>
            </div>
          ))}
          {p.filters.length < 8 && (
            <button
              onClick={() =>
                change({
                  filters: [...p.filters, { column: 0, op: "=", value: "" }],
                })
              }
            >{ui("+ Добавить условие")} </button>
          )}
          <button className="primary" onClick={() => run(t.table, p)}>{ui("Рассчитать")} </button>
        </fieldset>
      )}
    </div>
  );
}
