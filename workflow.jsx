/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import React, { useState, useEffect } from "react";
import { FileText, Link2 } from "lucide-react";
import "./workflow.css";
function useData(api, a, id, tick) {
  const [result, set] = useState(null);
  useEffect(() => {
    let live = true;
    api(a, { id })
      .then((r) => {
        if (live) set(r);
      })
      .catch((e) => {
        if (live) set({ error: e.message });
      });
    return () => {
      live = false;
    };
  }, [a, id, tick]);
  return result;
}
export function Related({ api, id, tick, go, spaces }) {
  const links = useData(api, "related", id, tick);
  if (!links?.length) return null;
  return (
    <div className="related">
      {[false, true].map((dir) => {
        const rows = links.filter((l) => l.outgoing === dir);
        return rows.length ? (
          <div key={String(dir)}>
            <b>
              {dir ? ui("Ссылки из документа") : ui("На эту страницу ссылаются")} ·{" "}
              {rows.length}
            </b>
            {rows.map((r) => (
              <button key={r.id} onClick={() => go(r.id)}>
                <Link2 />
                {r.title}
                <small>
                  {spaces.find((s) => s.id === r.space)?.title} / {r.folder}
                </small>
              </button>
            ))}
          </div>
        ) : null;
      })}
    </div>
  );
}
export function LinkPicker({ docs, onPick, close }) {
  const [q, change] = useState("");
  const found = docs.filter((d) =>
    (d.v.title + " " + d.path).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="veil" onMouseDown={close}>
      <div className="dialog flow" onMouseDown={(e) => e.stopPropagation()}>
        <div className="line">
          <b>{ui("Ссылка на документ")}</b>
          <span />
          <button onClick={close}>{ui("Закрыть")}</button>
        </div>
        <input
          autoFocus
          placeholder={ui("Введите название или путь")}
          value={q}
          onChange={(e) => change(e.target.value)}
        />
        {found.slice(0, 60).map((d) => (
          <button className="hit" key={d.id} onClick={() => onPick(d)}>
            <FileText />
            <span>
              {d.v.title}
              <small>{d.path}</small>
            </span>
          </button>
        ))}
        {!found.length && <small>{ui("Нет подходящих страниц")}</small>}
      </div>
    </div>
  );
}
