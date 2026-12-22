/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
import Excel from "exceljs";
import { convert } from "../convert.mjs";
import { compute, tablesIn } from "../aggregate.mjs";
const book = new Excel.Workbook(),
  sheet = book.addWorksheet("Расходы");
sheet.addRow(["Сервис", "Среда", "Цена"]);
for (let i = 1; i <= 102; i++)
  sheet.addRow(["svc" + i, i % 2 ? "DEV" : "PROD", i / 100]);
const [t] = tablesIn(
  await convert("xlsx", Buffer.from(await book.xlsx.writeBuffer())),
);
assert.equal(t.rows.length, 102);
const plan = {
  op: "sum",
  column: 2,
  group: null,
  filters: [{ column: 1, op: "=", value: "prod" }],
};
const calc = (patch) => compute(t, { ...plan, ...patch });
const result = calc({});
assert.deepEqual(result.values, [
  { key: "", value: "26,52", rows: 51, used: 51 },
]);
assert.equal(calc({ op: "count", column: null }).values[0].value, "51");
assert.equal(calc({ op: "avg" }).values[0].value, "0,52");
assert.equal(calc({ op: "min" }).values[0].value, "0,02");
assert.equal(calc({ op: "max" }).values[0].value, "1,02");
assert.equal(calc({ filters: [], group: 1 }).values.length, 2);
assert.equal(
  calc({ filters: [...plan.filters, { column: 2, op: ">", value: "1" }] })
    .matched,
  1,
);
assert.throws(() => calc({ column: 99 }));
assert.throws(() => calc({ op: "sql" }));
const run = (values) =>
  compute(
    { columns: ["Сумма"], rows: values.map((x) => [x]) },
    { op: "sum", group: null, column: 0, filters: [] },
  );
assert.equal(run(["0,1", "0.2", ""]).values[0].value, "0,3");
assert.equal(run(["1 000 ₽", "-99,5 ₽"]).values[0].value, "900,5 ₽");
assert.equal(run(["", ""]).blank, 2);
assert.throws(() => run(["2 кг", "3 м"]));
assert.throws(() => run(["1", "н/д"]));
console.log(
  "PASS XLSX 102 rows, exact decimal aggregates, grouping, compound filters, invalid units",
);
