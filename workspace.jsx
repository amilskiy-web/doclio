/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import { features } from "./edition/client";
import { Grants } from "./manage";
import React, { useState, useEffect } from "react";
import {
  Server,
  Code2,
  BookOpen,
  Cloud,
  Database,
  Layers,
  Briefcase,
  Globe,
  FlaskConical,
  Settings2,
  Upload,
  Plus,
  FileText,
  Table2,
  Star,
  Clock3,
  ChevronRight,
  FolderOpen,
  ListTree,
  X,
} from "lucide-react";
const icons = [
  Server,
  Code2,
  BookOpen,
  Cloud,
  Database,
  Layers,
  Briefcase,
  Globe,
  FlaskConical,
];
export function Badge({ n }) {
  const I = icons[n] || Server;
  return (
    <i className={"color" + (n % 3)}>
      <I />
    </i>
  );
}
export const num = (s) => s.icon ?? (s.id - 1) % 3;
export function Settings({ s, users, teams, save }) {
  const [settings, configure] = useState({}),
    [title, T] = useState(s.title),
    [icon, I] = useState(num(s)),
    [roles, R] = useState({}),
    [groups, G] = useState({});
  return (
    <form
      className="prefs"
      onSubmit={(e) => {
        e.preventDefault();
        save({ space: s.id, title, icon, roles, groups, ...settings });
      }}
    >
      <label>{ui("Название пространства")} <input
          required
          maxLength={60}
          value={title}
          onChange={(e) => T(e.target.value)}
        />
      </label>
      <div className="symbols">
        {icons.map((_, n) => (
          <button
            type="button"
            key={n}
            aria-label={(ui("Значок") + " ") + (n + 1)}
            className={icon === n ? "picked" : ""}
            onClick={() => I(n)}
          >
            <Badge n={n} />
          </button>
        ))}
      </div>
      {features.settings?.(s, settings, configure)}
      <Grants people={users} {...{ teams, s, roles, R, groups, G }} />
      <button className="primary" disabled={!title.trim()}>{ui("Сохранить изменения")} </button>
    </form>
  );
}
export function Contents({ id }) {
  const [headings, set] = useState([]),
    [active, mark] = useState(0),
    [open, setOpen] = useState(
      () => window.matchMedia("(min-width: 1250px)").matches,
    );
  useEffect(() => {
    let root = document.querySelector(".reading");
    if (!root) return;
    function scan() {
      set(
        [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((x) =>
          x.textContent.trim(),
        ),
      );
    }
    scan();
    const watch = new MutationObserver(scan);
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [id]);
  useEffect(() => {
    function scroll() {
      mark(
        Math.max(
          0,
          headings.findLastIndex((h) => h.getBoundingClientRect().top <= 120),
        ),
      );
    }
    scroll();
    window.addEventListener("scroll", scroll);
    return () => window.removeEventListener("scroll", scroll);
  }, [headings]);
  useEffect(() => {
    document.body.classList.toggle("tocOpen", open && headings.length > 0);
    return () => document.body.classList.remove("tocOpen");
  }, [open, headings]);
  const min = Math.min(...headings.map((h) => +h.tagName[1]));
  if (!headings.length) return null;
  return (
    <>
      <button
        className={"tocToggle" + (open ? " open" : "")}
        aria-expanded={open}
        aria-label={open ? ui("Свернуть содержание") : ui("Показать содержание")}
        title={open ? ui("Свернуть содержание") : ui("Показать содержание")}
        onClick={() => setOpen(!open)}
      >
        <ListTree />
        <span>{ui("Содержание")}</span>
      </button>
      <div className="tocDock">
        <nav className={"toc" + (open ? " open" : "")} inert={!open}>
          <h3>
            <ListTree />{ui("Содержание")} <button
              className="tocClose"
              aria-label={ui("Свернуть содержание")}
              title={ui("Свернуть")}
              onClick={() => setOpen(false)}
            >
              <X />
            </button>
          </h3>
          {headings.map((h, i) => (
            <button
              key={i}
              className={active === i ? "active" : ""}
              style={{ paddingLeft: 12 + (+h.tagName[1] - min) * 10 }}
              onClick={() => {
                h.scrollIntoView({ behavior: "smooth" });
                mark(i);
                if (!window.matchMedia("(min-width: 1250px)").matches)
                  setOpen(false);
              }}
            >
              {h.textContent}
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}
