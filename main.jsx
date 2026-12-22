/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { LanguagePicker } from "./preferences";
import { english, ui, locale } from "./locale.mjs";
import { features } from "./edition/client";
import { Related } from "./workflow";
import { Alerts, Discussion, Templates } from "./social.jsx";
import { Bell, Files, MessageSquare } from "lucide-react";
import { Management, Password, Branches, FolderForm } from "./manage";
import { SpacePage, ThemeButton } from "./space";
import { storeWidths } from "./tables";
import { Dashboard as Home } from "./dashboard";
import { Contents, Settings, Badge, num } from "./workspace";
import {
  PanelLeftOpen,
  PanelLeftClose,
  House,
  Settings2,
  Maximize2,
  Minimize2,
} from "lucide-react";
import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Article, Icon } from "./editor";
import { Finder, Review, Merge, Changes } from "./review";
import { FilePenLine } from "lucide-react";
import {
  Search,
  Star,
  FileText,
  Upload,
  Download,
  History,
  Plus,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Trash2,
  Settings as SettingsIcon,
  PanelLeft,
  Pencil,
  BookOpen,
  Folder,
  Table2,
  Clock3,
  Check,
  X,
  Link2,
  Layers,
  Server,
  Code2,
  Menu,
  RotateCcw,
} from "lucide-react";
import "@fontsource-variable/inter";

import "./style.css";
const date = (v) =>
  new Date(v).toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
import { BatchImport, readDocument, uploadHint } from "./batch-import";
import { Writer, captureText } from "./writer";
import { Knowledge } from "./knowledge.jsx";
import { Maintenance } from "./maintenance.jsx";
import {AgentSettings} from "./agent-settings";
import { Preferences } from "./preferences";
import { AISettings } from "./ai-panel";
const api = async (action, b = {}, signal, onText) => {
  let r = await fetch("/api/" + action, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(["setup","knowledge","writer"].includes(action) ? {...b,language:english?"en":"ru"} : b),
  });
  if (
    onText &&
    r.headers.get("content-type")?.includes("application/x-ndjson")
  ) {
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error(ui("Поток ответа прерван"));
      const lines = (pending + value).split("\n");
      pending = lines.pop();
      for (const line of lines) {
        const frame = JSON.parse(line);
        if (frame.error)
          throw Object.assign(Error(ui(frame.error)), { status: frame.status });
        if (frame.result) return frame.result;
        if (typeof frame.text === "string") onText(frame.text);
      }
    }
  }
  let x = await r.json();
  if (!r.ok)
    throw Object.assign(Error(ui(x.error || "Ошибка")), { status: r.status });
  return x;
};
function ColorSparkles() {
  return (
    <svg
      aria-hidden="true"
      className="colorSparkles"
      viewBox="0 0 64 64"
      fill="none"
    >
      {/* icon/doclio-ai-magic.svg, drawn on its native 64×64 grid.
          The source art is optically left-heavy (main star axis at x=28 of 64),
          so it is shifted and scaled 0.9 to put the star tips exactly on x=32
          while keeping the green spark inside the box. */}
      <g transform="translate(6.8 3.2) scale(0.9)">
        <path
          d="M28 7 C29.5 7 30.2 8.3 30.7 10.5 C34 25 36 27 50.5 30.3 C55.2 31.4 55.2 34.6 50.5 35.7 C36 39 34 41 30.7 55.5 C29.6 60.2 26.4 60.2 25.3 55.5 C22 41 20 39 5.5 35.7 C.8 34.6 .8 31.4 5.5 30.3 C20 27 22 25 25.3 10.5 C25.8 8.3 26.5 7 28 7Z"
          fill="#002DE0"
        />
        <path
          d="M51 2 C52.8 10.5 54.5 12.2 63 14 C54.5 15.8 52.8 17.5 51 26 C49.2 17.5 47.5 15.8 39 14 C47.5 12.2 49.2 10.5 51 2Z"
          fill="#00AD4E"
        />
        <path
          d="M11 44 C12.3 50.4 13.6 51.7 20 53 C13.6 54.3 12.3 55.6 11 62 C9.7 55.6 8.4 54.3 2 53 C8.4 51.7 9.7 50.4 11 44Z"
          fill="#F2B800"
        />
      </g>
    </svg>
  );
}
function Logo() {
  return (
    <div className="logo">
      <img src="/favicon.svg" />
      Doclio
    </div>
  );
}
function download(p) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([p.md], { type: "text/markdown" }));
  a.download = p.title + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function Diagnostics({ md }) {
  const relative = [...md.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].filter(
    (m) => !m[1].startsWith("/api/file/") && !m[1].startsWith("data:"),
  );
  const html = /<(?:iframe|table|div|script|details|style|img)\b/i.test(md);
  return !html && !relative.length ? null : (
    <div className="mdWarning">
      {relative.length > 0 && (
        <p>{ui("Изображения вне Doclio ·")} {relative.length}{ui(". Приложите файлы вручную, чтобы они отображались у коллег.")} </p>
      )}
      {html && (
        <p>{ui("HTML может отображаться неполно. Проверьте предпросмотр перед публикацией.")} </p>
      )}
    </div>
  );
}
function App() {
  const [tick, pulse] = state(0),
    [backupProblem, backupWarning] = state(null),
    [count, unread] = state(0),
    [pendingCount, pendingBadge] = state(0),
    [quote, excerpt] = state(""),
    [thread, targetThread] = state(null),
    [generation, increment] = state(0);
  const editorRef = useRef(),
    rawRef = useRef(),
    writerSnapshot = useRef(),
    [undoAI, rememberAI] = state(null);
  const noticeHash = useRef(null);
  const refresh = () => pulse((n) => n + 1);
  const [teams, setTeams] = state([]),
    [folderMode, folderDialog] = state("");
  const routes = ["", "recent", "favorites", "spaces"];
  const [wide, focusMode] = state(false),
    [modal, open] = state("");
  function favorite(id) {
    const next = stars.includes(id)
      ? stars.filter((x) => x !== id)
      : [id, ...stars];
    star(next);
    localStorage["stars" + user.id] = JSON.stringify(next);
  }
  function home(i) {
    go(routes[i] ?? "");
  }
  function finder() {
    search("");
    open(ui("Поиск"));
  }
  useEffect(() => {
    const media = matchMedia("(max-width:900px)");
    const change = () =>
      fold(media.matches || localStorage.getItem("doclio.fold") === "yes");
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const escape = (e) => {
      if (e.key === "Escape" && !modal) {
        if (wide && !document.querySelector(".theatre")) focusMode(false);
        else if (innerWidth <= 900) fold(true);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [modal, wide]);
  const [data, set] = state({}),
    [id, select] = state(location.hash.slice(1)),
    [draft, edit] = state(),
    [q, search] = state(""),
    [collapsed, toggle] = state({}),
    [hide, fold] = state(
      innerWidth <= 900 || localStorage.getItem("doclio.fold") === "yes",
    ),
    [err, msg] = state(""),
    [users, list] = state([]),
    [versions, history] = state([]),
    [a, A] = state(0),
    [b, B] = state(0),
    [stars, star] = state([]),
    [busy, wait] = state(false),
    [titleStuck, setTitleStuck] = state(false);
  const input = useRef(),
    timer = useRef();
  const { user, spaces = [], docs = [] } = data;
  useEffect(() => {
    if (!draft) rememberAI(null);
  }, [draft?.draftId]);
  useEffect(() => {
    if (modal !== ui("Краткое содержание") && modal !== ui("AI-помощник"))
      writerSnapshot.current = null;
  }, [modal]);
  const pathsFor = (sid) =>
    (data.folders || []).filter((f) => f.space === sid).map((f) => f.path);
  const alive = docs.filter((d) => !d.trash);

  useEffect(() => {
    if (!user || user.must_change) return;
    let live = true;
    const checkBadges = () =>
      api("badges")
        .then((r) => {
          if (live) {
            unread(r.unread + (r.backupProblem ? 1 : 0));
            backupWarning(r.backupProblem);
            pendingBadge(r.pending);
          }
        })
        .catch(() => {
          if (live) unread(0);
        });
    checkBadges();
    const monitor = user.admin ? setInterval(checkBadges, 30000) : null;
    return () => {
      clearInterval(monitor);
      live = false;
    };
  }, [tick, user?.id, user?.must_change]);
  const openDiscussion = (text = "", root = null) => {
    excerpt(text);
    targetThread(root);
    open(ui("Комментарии"));
  };
  const selected = alive.find((d) => d.id === id);
  const [loaded, receive] = state(null),
    [fetchError, readError] = state(""),
    [retry, repeat] = state(0);
  const [mode, switchMode] = state(ui("Визуальный")),
    [mine, showMine] = state([]),
    [status, report] = state(""),
    [conflict, compare] = state(null);
  const editingNow = useRef();
  const publishing = useRef(null);
  const uploadsInFlight = useRef(0);
  editingNow.current = draft;
  const pendingSave = useRef(),
    queue = useRef(Promise.resolve()),
    jump = useRef("");
  const doc =
    selected &&
    loaded?.id === selected.id &&
    loaded.rev === selected.rev &&
    loaded.space === selected.space
      ? { ...selected, v: loaded.v }
      : null;
  useEffect(() => {
    if (!doc || draft) {
      setTitleStuck(false);
      return;
    }
    const title = document.querySelector(".document > h1");
    if (!title) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const bar = document.querySelector(".shell .topbar");
      const edge = bar ? bar.getBoundingClientRect().bottom : 58;
      setTitleStuck(title.getBoundingClientRect().bottom <= edge);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [doc?.id, doc?.rev, draft]);
  useEffect(() => {
    let stop = false;
    readError("");
    if (!selected) {
      receive(null);
      return;
    }
    api("page", { id: selected.id, view: true })
      .then((d) => {
        if (!stop) {
          receive(d);
          if (selected.rev !== d.rev) load();
        }
      })
      .catch((e) => {
        if (!stop) readError(e.message);
      });
    return () => {
      stop = true;
    };
  }, [selected?.id, selected?.space, selected?.rev, retry]);
  useEffect(() => {
    if (!doc || draft || modal || !jump.current) return;
    const handle = setTimeout(() => {
      const text = jump.current.replace(/[*_`]/g, "");
      const heading = [
        ...document.querySelectorAll(
          ".document > h1, .reading :is(h1,h2,h3,h4,h5,h6)",
        ),
      ].find((h) => h.textContent.trim() === text.trim());
      heading?.scrollIntoView({ block: "center" });
      jump.current = "";
    }, 200);
    return () => clearTimeout(handle);
  }, [doc?.id, modal, draft]);
  const tab = Math.max(0, routes.indexOf(id));
  const spaceRoute = id.startsWith("space/");
  const current = spaceRoute ? Number(id.split("/")[1]) : null;
  const activeSpace = spaces.find((s) => s.id === current);
  let folder = "";
  if (spaceRoute) {
    try {
      folder = decodeURIComponent(id.split("/")[2] || "");
    } catch {}
  }
  function enter(sid, path = "") {
    go("space/" + sid + (path ? "/" + encodeURIComponent(path) : ""));
  }
  const [setting, configure] = state(),
    [recent, recently] = state([]),
    [pending, pendingFile] = state(null);
  const [batch, setBatch] = state(null);
  useEffect(() => {
    if (modal !== ui("Загрузка документов")) setBatch(null);
    if (modal !== ui("Выберите пространство")) pendingFile(null);
  }, [modal]);
  const target = useRef();
  const writable = spaces.filter((s) => s.role !== "reader");
  const space =
    spaces.find((s) => s.id === (draft?.space || doc?.space || current)) ||
    writable[0] ||
    spaces[0];
  const can = !!space && space.role !== "reader";
  useEffect(() => {
    if (!user) return;
    let k = "recent:" + user.id;
    let ids = JSON.parse(localStorage[k] || "[]");
    if (doc) {
      ids = [doc.id, ...ids.filter((i) => i !== doc.id)].slice(0, 30);
      localStorage[k] = JSON.stringify(ids);
    }
    recently(ids);
  }, [user?.id, doc?.id]);
  useEffect(() => {
    const change = () => {
      if (noticeHash.current && location.hash.slice(1) === noticeHash.current) {
        noticeHash.current = null;
        return;
      }
      focusMode(false);
      select(location.hash.slice(1));
      open("");
      edit(null);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const prefix = "draft:" + user?.id + ":";
  const tabId = useRef(crypto.randomUUID());
  const revisions = useRef(new Map());
  const failedDrafts = useRef(new Set());
  const [otherDraft, showOther] = state(null);
  const key = (p) => prefix + p.draftId + ":" + tabId.current;
  const revision = (p) => revisions.current.get(p.draftId) ?? p.draftRev ?? 0;
  const snapshot = (p) => ({ ...p, draftRev: revision(p) });
  async function draftConflict(p) {
    let other;
    try {
      other = await api("resume", { key: p.draftId });
    } catch {}
    if (editingNow.current?.draftId !== p.draftId) return;
    showOther(other);
    report(ui("Ошибка сохранения · конфликт"));
    open(ui("Конфликт черновика"));
  }
  function flush() {
    const p = pendingSave.current;
    if (!p) return queue.current;
    pendingSave.current = null;
    queue.current = queue.current.then(async () => {
      try {
        const sent = snapshot(p);
        const { draftRev } = await api("draft", sent);
        revisions.current.set(p.draftId, draftRev);
        failedDrafts.current.delete(p.draftId);
        if (!pendingSave.current && editingNow.current === p)
          report(ui("Сохранено на сервере"));
        try {
          const stored = localStorage.getItem(key(p));
          if (stored === JSON.stringify(sent)) localStorage.removeItem(key(p));
          else if (stored && JSON.parse(stored).draftRev === sent.draftRev)
            localStorage.setItem(
              key(p),
              JSON.stringify({ ...JSON.parse(stored), draftRev }),
            );
        } catch {}
        return true;
      } catch (e) {
        failedDrafts.current.add(p.draftId);
        if (e.status === 409) await draftConflict(p);
        else if (editingNow.current === p)
          report(ui("Ошибка сохранения · повторить"));
        return false;
      }
    });
    return queue.current;
  }
  useEffect(() => {
    if (!draft || !pendingSave.current) return;
    const t = setTimeout(flush, 650);
    return () => clearTimeout(t);
  }, [draft]);
  const latestFlush = useRef();
  latestFlush.current = flush;
  useEffect(() => {
    const handler = () => latestFlush.current();
    window.addEventListener("pagehide", handler);
    window.addEventListener("hashchange", handler);
    return () => {
      window.removeEventListener("pagehide", handler);
      window.removeEventListener("hashchange", handler);
    };
  }, []);
  async function drafts() {
    await flush();
    const rows = await api("drafts");
    for (const k of Object.keys(localStorage).filter((k) =>
      k.startsWith(prefix),
    )) {
      try {
        const local = JSON.parse(localStorage[k]);
        if (
          !writable.some((s) => s.id === local.space) ||
          (local.id &&
            !alive.some((d) => d.id === local.id && d.space === local.space))
        )
          continue;

        rows.unshift({
          local,
          k,
          space: local.space,
          key: k,
          title: local.title,
        });
      } catch {}
    }
    showMine(rows);
    open(ui("Черновики"));
  }
  function notice(m) {
    msg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => msg(""), 5000);
  }
  async function load() {
    const d = await api("init");
    set(d);
    if (d.user) star(JSON.parse(localStorage["stars" + d.user.id] || "[]"));
  }
  useEffect(() => {
    load();
    function failed(e) {
      notice(e.reason.message);
      e.preventDefault();
    }
    function keys(e) {
      if (e.key === "Escape") open("");
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === "KeyK" || e.key.toLowerCase() === "k")
      ) {
        e.preventDefault();
        search("");
        open(ui("Поиск"));
      }
    }
    window.addEventListener("unhandledrejection", failed);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("unhandledrejection", failed);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  function go(id) {
    flush();
    focusMode(false);
    select(id);
    location.hash = id;
    edit(null);
    open("");
    if (innerWidth <= 900) fold(true);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!user || user.must_change) return;
    let cancelled = false;
    const stream = new EventSource("/api/events");
    async function sync() {
      try {
        const scope = await api("scope");
        if (cancelled) return;
        refresh();
        if (scope.id !== user.id) {
          location.reload();
          return;
        }
        const lost = spaces.some(
          (s) => !scope.spaces.some((n) => n.id === s.id && n.role === s.role),
        );
        const snapshot = {
          id: user.id,
          runtime: data.runtime,
          spaces,
          folders: data.folders,
          index: docs.map((d) => [d.id, d.rev, d.folder, d.space, d.trash]),
        };
        if (JSON.stringify(scope) !== JSON.stringify(snapshot)) {
          const next = await api("init");
          if (cancelled) return;
          const removed = new Set(alive.map((d) => d.id));
          for (const d of next.docs) if (!d.trash) removed.delete(d.id);
          if (
            lost ||
            removed.has(location.hash.slice(1)) ||
            removed.has(editingNow.current?.id)
          ) {
            pendingSave.current = null;
            compare(null);
            showMine([]);
            open("");
            edit(null);
            history([]);
            search("");
            notice(
              lost ? ui("Права доступа изменились") : ui("Список документов изменился"),
            );
          }
          open((current) =>
            features.unavailable?.(next.runtime, current) ? "" : current,
          );
          set(next);
        }
      } catch (e) {
        if (!cancelled && e.status === 401) location.reload();
      }
    }
    stream.onmessage = sync;
    window.addEventListener("focus", sync);
    return () => {
      cancelled = true;
      stream.close();
      window.removeEventListener("focus", sync);
    };
  }, [data]);
  if (user?.must_change)
    return (
      <main className="login">
        <ThemeButton />
        <Password api={api} forced done={load} />
        <button
          className="exitPassword"
          onClick={async () => {
            await api("logout");
            location.reload();
          }}
        >{ui("Выйти")} </button>
      </main>
    );
  if (!user)
    return (
      <main className="login">
        <ThemeButton />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            try {
              await api(
                data.setup ? "setup" : "login",
                Object.fromEntries(new FormData(e.target)),
              );
              await load();
            } finally {
              wait(false);
            }
          }}
        >
          <Logo />
          <LanguagePicker />
          {data.setup === undefined ? (
            ui("Загрузка…")
          ) : (
            <>
              <h2>
                {data.setup ? ui("Создайте администратора") : ui("Вход в базу знаний")}
              </h2>
              {data.setup && (
                <>
                  <p>{ui("Первый запуск Doclio. Эта учётная запись получит доступ к управлению проектами и сотрудниками.")} </p>
                  {data.requiresToken && (
                    <input
                      required
                      name="setupToken"
                      type="password"
                      placeholder={ui("Код первого запуска")}
                    />
                  )}
                  <input name="name" required placeholder={ui("Имя и фамилия")} />
                </>
              )}
              <input name="login" required placeholder={ui("Логин")} />
              <input
                name="password"
                required
                type="password"
                minLength={data.setup ? 10 : 1}
                placeholder={data.setup ? ui("Пароль от 10 символов") : ui("Пароль")}
              />
              <button disabled={busy} className="primary">
                {data.setup ? ui("Создать и войти") : ui("Войти")}
                <ChevronRight />
              </button>
            </>
          )}
          <small>{err}</small>
        </form>
      </main>
    );
  function launchWriter(published = false) {
    const d = published ? doc : editingNow.current;
    if (!d) return;
    writerSnapshot.current = {
      published,
      page: d.id ?? null,
      space: d.space,
      rev: d.rev,
      title: published ? d.v.title : d.title,
      md: published ? "" : d.md,
      draftId: d.draftId,
      selection: published
        ? null
        : captureText(d, rawRef.current, editorRef.current),
    };
    open(published ? ui("Краткое содержание") : ui("AI-помощник"));
  }
  function applyWriter(output, kind) {
    const old = writerSnapshot.current,
      d = editingNow.current;
    const stale = () => {
      throw Error(ui("Черновик изменился. Откройте помощника заново."));
    };
    if (
      !d ||
      d.draftId !== old.draftId ||
      d.md !== old.md ||
      publishing.current ||
      uploadsInFlight.current
    )
      stale();
    const sel = old.selection;
    if (sel && (kind === "improve" || kind === "proof"))
      output = sel.text.match(/^\s*/)[0] + output + sel.text.match(/\s*$/)[0];
    if (kind === "generate" || kind === "summary" || !sel?.plain) {
      let md = output;
      if (kind === "generate")
        md = d.md.trim() ? d.md + "\n\n" + output : output;
      else if (kind === "summary")
        md = (ui("## Краткое содержание") + "\n\n") + output + "\n\n" + d.md;
      else if (sel)
        md = d.md.slice(0, sel.start) + output + d.md.slice(sel.end);
      update({ md });
      increment((i) => i + 1);
    } else {
      const ed = sel.editor;
      if (ed.isDestroyed || ed.state.doc !== sel.original || !sel.simple)
        stale();
      const marks = ed.state.doc.slice(sel.from, sel.to).content.firstChild
        .marks;
      ed.view.dispatch(
        ed.state.tr.replaceWith(
          sel.from,
          sel.to,
          ed.schema.text(output, marks),
        ),
      );
      if (ed.state.doc === sel.original) stale();
    }
    rememberAI({ before: d.md, after: editingNow.current.md, id: d.draftId });
    notice(ui("Изменения внесены в черновик"));
  }
  function begin(p) {
    rememberAI(null);
    flush();
    if (p.id && p.baseFolder === undefined) p.baseFolder = p.folder;
    delete p.v;
    p.draftId = p.draftId || crypto.randomUUID();
    revisions.current.set(p.draftId, p.draftRev ?? 0);
    failedDrafts.current.delete(p.draftId);
    p.tags = Array.isArray(p.tags) ? p.tags.join(", ") : p.tags || "";
    switchMode(ui("Визуальный"));
    report(ui("Нет изменений"));
    open("");
    edit(p);
    if (p.resume && !p.recover) report(ui("Сохранено на сервере"));
    else if (p.format || p.recover) persist(p);
  }
  function persist(p) {
    pendingSave.current = p;
    report(ui("Сохранение…"));
    try {
      localStorage.setItem(key(p), JSON.stringify(snapshot(p)));
    } catch {
      notice(ui("Не удалось записать локальную копию"));
    }
  }
  function update(changes) {
    // Tiptap may deliver a delayed layout transaction while publication is pending.
    // Never schedule another write for a closed editor or a frozen snapshot.
    if (
      !draft ||
      editingNow.current?.draftId !== draft.draftId ||
      publishing.current === draft.draftId
    )
      return;
    const p = { ...editingNow.current, ...changes };
    editingNow.current = p;
    edit(p);
    persist(p);
  }
  function create(s = space, folder = "", v = { title: "", md: "" }) {
    if (!s || s.role === "reader")
      return notice(ui("Выберите проект с правом редактирования"));
    begin({ space: s.id, folder, rev: 0, ...v });
  }

  function choose(s) {
    target.current = s;
    input.current.click();
  }
  async function settings(s) {
    configure(s);
    const directory = await api("directory", { space: s.id });
    list(directory.people);
    setTeams(directory.teams);
    open(ui("Настройки пространства"));
  }
  function addSpace() {
    open(ui("Новое пространство"));
  }
  async function relocate(d, s, path) {
    if (d.folder === path) return;
    await api("relocate", { id: d.id, space: s.id, rev: d.rev, folder: path });
    await load();
    notice((ui("Перемещено в") + " ") + (path || s.title));
  }
  function moveInside(e, s, path) {
    const d = alive.find(
      (x) => x.id === e.dataTransfer.getData("application/doclio"),
    );
    if (d && d.space === s.id && !draft) {
      e.preventDefault();
      e.stopPropagation();
      relocate(d, s, path);
    } else if (!draft && e.dataTransfer.files.length) {
      e.preventDefault();
      e.stopPropagation();
      importFiles(e.dataTransfer.files, s, path);
    }
  }
  function drop(s, destination = "") {
    return {
      onDragOver: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!draft && s.role !== "reader")
          e.currentTarget.classList.add("landing");
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.classList.remove("landing");
      },
      onDrop: async (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.classList.remove("landing");
        if (draft) return notice(ui("Сначала завершите редактирование"));
        if (s.role === "reader")
          return notice(ui("Нет прав на добавление документов"));
        const d = alive.find(
          (x) => x.id === e.dataTransfer.getData("application/doclio"),
        );
        if (d) {
          if (d.space === s.id) return relocate(d, s, destination);
          return notice(ui("Перенос между пространствами отключён"));
        } else importFiles(e.dataTransfer.files, s, destination);
      },
    };
  }
  async function importFiles(inputFiles, s, destination) {
    const files = Array.from(inputFiles);
    if (!files.length || busy || batch) return;
    if (!s) {
      pendingFile(files);
      open(ui("Выберите пространство"));
      return;
    }
    if (s.role === "reader") return notice(ui("Нет прав на загрузку"));
    const path =
      destination ??
      (s.id === doc?.space ? doc.folder : s.id === current ? folder : "");
    if (files.length > 1) {
      setBatch({
        files,
        space: s.id,
        folder: path,
        titles: alive.filter((d) => d.space === s.id).map((d) => d.v.title),
      });
      open(ui("Загрузка документов"));
      return;
    }
    wait(true);
    open("");
    try {
      const v = await readDocument(files[0], s.id, api);
      const { title } = v;
      const same = alive.find((d) => d.space === s.id && d.v.title === title);
      if (
        same &&
        confirm(
          ui("Документ уже есть. Подготовить новую версию? Отмена создаст отдельную копию."),
        )
      )
        begin({ ...same, tags: same.v.tags, ...v });
      else create(s, path, { ...v, title: title + (same ? (" " + ui("(копия)")) : "") });
    } catch (e) {
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  async function save(p, submit = false) {
    if (busy) return;
    if (!p.title.trim()) return notice(ui("Введите название документа"));
    if (uploadsInFlight.current) return notice(ui("Дождитесь загрузки вложения"));
    if (p.draftId) {
      if (publishing.current || editingNow.current?.draftId !== p.draftId)
        return;
      publishing.current = p.draftId;
      p = editingNow.current;
    }
    wait(true);
    try {
      await flush();
      if (p.draftId && failedDrafts.current.has(p.draftId)) {
        if (status.startsWith(ui("Ошибка"))) {
          persist(p);
          if (!(await flush())) return;
        } else return notice(ui("Проверьте сохранение черновика"));
      }
      const { v: unused, ...payload } = snapshot(p);
      const r = await api(
        features.publishAction(
          spaces.find((s) => s.id === p.space),
          submit,
        ),
        payload,
      );
      if (p.draftId) {
        if (pendingSave.current?.draftId === p.draftId)
          pendingSave.current = null;
        revisions.current.delete(p.draftId);
        failedDrafts.current.delete(p.draftId);
      }
      if (features.onSaved?.(r, open, notice)) {
        if (p.draftId) localStorage.removeItem(key(p));
        edit(null);
        return;
      }
      storeWidths(user.id + ":" + r.id, p.columnSizes);
      if (p.draftId) localStorage.removeItem(key(p));
      try {
        await load();
      } catch {
        go(r.id);
        return notice(ui("Страница сохранена. Обновите список документов."));
      }
      go(r.id);
      notice(r.unchanged ? ui("Содержимое не изменилось") : ui("Версия опубликована"));
    } catch (e) {
      if (e.status === 409 && /^(Черновик|Draft)/.test(e.message))
        return await draftConflict(p);
      if (e.status === 409 && p.id && draft) {
        const latest = await api("page", { id: p.id });
        if (latest.space !== p.space)
          return notice(ui("Документ перемещён в другое пространство"));
        compare(latest);
        open(ui("Конфликт версий"));
      } else notice(e.message);
    } finally {
      publishing.current = null;
      wait(false);
    }
  }
  async function access() {
    list(await api("users"));
    setTeams(await api("teams"));
    open(ui("Участники"));
  }
  async function showVersions() {
    const v = await api("history", { id: doc.id, space: doc.space });
    if (!v.length) return notice(ui("История недоступна"));
    history(v);
    A(Math.max(0, v.length - 2));
    B(v.length - 1);
    open(ui("История версий"));
  }
  async function trash(d) {
    if (!d.trash && !confirm(ui("Переместить в корзину?"))) return;
    await api("trash", { id: d.id, space: d.space, trash: !d.trash });
    await load();
    go(d.trash ? d.id : "");
  }
  function nav(d) {
    return (
      <button
        key={d.id}
        draggable={!draft && writable.some((s) => s.id === d.space)}
        onDragStart={(e) => e.dataTransfer.setData("application/doclio", d.id)}
        className={"page " + (doc?.id === d.id && !draft ? "active" : "")}
        onClick={() => go(d.id)}
      >
        {d.v.tabular ? <Table2 /> : <FileText />}
        <span>{d.v.title}</span>
      </button>
    );
  }
  function toggleTree() {
    if (innerWidth > 900)
      localStorage.setItem("doclio.fold", hide ? "no" : "yes");
    fold(!hide);
  }
  const preferencesChild = [ui("API и MCP"),
    ui("Резервное копирование и обслуживание"),
    ui("Участники"),
    ui("Смена пароля"),
    ui("Настройки пространства"),
    "Doclio AI",
    ...(features.adminSettings || []).map(([name]) => name),
  ].includes(modal);
  const sections = [
    [
      ui("Главная"),
      House,
      () => home(0),
      !spaceRoute && !doc && !draft && tab === 0,
    ],
    [ui("Пространства"), Layers, () => home(3), id === "spaces" && !draft],
    [
      ui("Недавние"),
      Clock3,
      () => home(1),
      !spaceRoute && !doc && !draft && tab === 1,
    ],
    [
      ui("Избранное"),
      Star,
      () => home(2),
      !spaceRoute && !doc && !draft && tab === 2,
    ],
    ...(writable.length
      ? [[ui("Черновики"), FilePenLine, drafts, modal === ui("Черновики")]]
      : []),
    ...features.navigation({
      writable,
      user,
      open,
      modal,
      runtime: data.runtime,
    }),
    [ui("Корзина"), Trash2, () => open(ui("Корзина")), modal === ui("Корзина")],
  ];
  const initials = user.name
    .split(" ")
    .map((x) => x[0])
    .slice(0, 2)
    .join("");
  const saved = stars.includes(doc?.id);
  const toggleBtn = (k) => toggle({ ...collapsed, [k]: !collapsed[k] });
  return (
    <div
      className={
        "shell" +
        (hide || wide ? " hidden" : "") +
        (wide ? " expanded" : "") +
        (!doc && !draft ? " onHome" : "")
      }
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!draft && !modal && e.dataTransfer.files.length)
          importFiles(e.dataTransfer.files, doc || activeSpace ? space : null);
      }}
    >
      {!hide && !wide && (
        <button
          aria-label={ui("Скрыть меню")}
          className="backdrop"
          onClick={() => fold(true)}
        />
      )}
      {!hide && !wide && (
        <aside>
          <div className="caption line">{ui("Пространства")} <span />
            {user.admin && (
              <Icon
                icon={Plus}
                label={ui("Создать пространство")}
                onClick={addSpace}
              />
            )}
          </div>
          <div className="tree">
            {spaces.map((s, i) => {
              let group = alive.filter((d) => d.space === s.id),
                C = collapsed[s.id] ? ChevronRight : ChevronDown;
              return (
                <section key={s.id} {...drop(s)}>
                  <div className="line">
                    <button
                      className="branch"
                      aria-label={
                        (collapsed[s.id] ? (ui("Развернуть") + " ") : (ui("Свернуть") + " ")) +
                        s.title
                      }
                      aria-expanded={!collapsed[s.id]}
                      onClick={() => toggleBtn(s.id)}
                    >
                      <C />
                    </button>
                    <button
                      className={
                        "project " +
                        (current === s.id && !draft ? "active" : "")
                      }
                      aria-current={
                        current === s.id && !draft ? "page" : undefined
                      }
                      onClick={() => enter(s.id)}
                    >
                      <Badge n={num(s)} />
                      <span title={s.title}>{s.title}</span>
                    </button>
                    {s.role === "owner" && (
                      <Icon
                        label={(ui("Настройки") + " ") + s.title}
                        icon={Settings2}
                        onClick={() => settings(s)}
                      />
                    )}
                    {s.role !== "reader" && (
                      <Icon
                        label={(ui("Создать в") + " ") + s.title}
                        icon={Plus}
                        onClick={() =>
                          create(s, s.id === current ? folder : "")
                        }
                      />
                    )}
                  </div>
                  {!collapsed[s.id] && (
                    <Branches
                      paths={pathsFor(s.id)}
                      docs={group}
                      {...{ nav, s, collapsed, enter, current, folder }}
                      toggle={toggleBtn}
                      move={moveInside}
                    />
                  )}
                </section>
              );
            })}
          </div>
        </aside>
      )}
      {!wide && (
        <nav className="rail" aria-label={ui("Основные разделы")}>
          {sections.map(([name, Symbol, action, selected]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-current={selected ? "page" : undefined}
              className={selected ? "selected" : ""}
              data-hint={name}
              onClick={action}
            >
              <Symbol />
              {features.badge?.(name, pendingCount)}
              <span>{name}</span>
            </button>
          ))}
          <div className="railEnd" />
          <button
            aria-label={ui("Настройки")}
            data-hint={ui("Настройки")}
            className={
              modal === ui("Настройки") || preferencesChild ? "selected" : ""
            }
            onClick={() => open(ui("Настройки"))}
          >
            <SettingsIcon />
            <span>{ui("Настройки")}</span>
          </button>
          <button
            className="railFold"
            data-hint={hide ? ui("Показать дерево") : ui("Свернуть дерево")}
            aria-expanded={!hide}
            aria-label={hide ? ui("Показать дерево") : ui("Свернуть дерево")}
            onClick={toggleTree}
          >
            {hide ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </nav>
      )}
      <main>
        <header className="line topbar">
          {!wide && (
            <button
              className="mobileMenu"
              aria-label={hide ? ui("Меню") : ui("Закрыть меню")}
              aria-expanded={!hide}
              onClick={toggleTree}
            >
              {hide ? <Menu /> : <X />}
            </button>
          )}
          <button
            className="brandLink"
            aria-label={ui("Doclio — на главную")}
            onClick={() => home(0)}
          >
            <img src="/favicon.svg" alt="" /> <b>Doclio</b>
          </button>
          <button
            className="globalSearch"
            onClick={finder}
            aria-label={ui("Поиск по базе знаний")}
          >
            <Search />
            <span>{ui("Поиск по базе знаний…")}</span>
            <kbd>Ctrl+K</kbd>
          </button>
          <span />
          {!draft && (
            <Icon
              icon={ColorSparkles}
              label={ui("Спросить Doclio")}
              onClick={() => open(ui("Спросить Doclio"))}
            />
          )}
          {(draft || doc) && (
            <Icon
              active={wide}
              icon={wide ? Minimize2 : Maximize2}
              label={wide ? ui("Обычный вид") : ui("На всю ширину")}
              onClick={() => focusMode(!wide)}
            />
          )}
          {draft ? (
            <>
              <Icon
                label={ui("Скачать правку")}
                icon={Download}
                onClick={() => download(draft)}
              />
              <button
                disabled={busy}
                onClick={async () => {
                  if (
                    status !== ui("Нет изменений") &&
                    !confirm(ui("Удалить этот черновик?"))
                  )
                    return;
                  pendingSave.current = null;
                  await queue.current;
                  if (status !== ui("Нет изменений"))
                    try {
                      await api("discard", {
                        key: draft.draftId,
                        draftRev: revision(draft),
                      });
                    } catch (e) {
                      if (e.status === 409) return draftConflict(draft);
                      return notice(e.message);
                    }
                  localStorage.removeItem(key(draft));
                  edit(null);
                }}
              >{ui("Отменить")} </button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => save(draft)}
              >
                <Check />
                {ui(features.publishLabel(space))}
              </button>
            </>
          ) : (
            (spaceRoute
              ? activeSpace && activeSpace.role !== "reader"
              : doc
                ? can
                : writable.length > 0) && (
              <>
                <input
                  ref={input}
                  type="file"
                  multiple
                  hidden
                  accept=".md,.xlsx,.csv,.doc,.docx"
                  onChange={(e) => {
                    importFiles(
                      e.target.files,
                      target.current ??
                        (selected
                          ? spaces.find((s) => s.id === selected.space)
                          : activeSpace),
                    );
                    target.current = null;
                    e.target.value = "";
                  }}
                />
                <button
                  className="outline uploadFile"
                  title={uploadHint}
                  disabled={busy}
                  onClick={() => choose(doc || (current && can) ? space : null)}
                >
                  <Upload />
                  {busy ? ui("Загрузка…") : ui("Загрузить файлы")}
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    doc || (current && can)
                      ? create(space, doc?.folder || folder)
                      : (pendingFile(null), open(ui("Выберите пространство")))
                  }
                >
                  <Plus />{ui("Создать")} </button>
              </>
            )
          )}
          <button
            className="newsBell"
            title={ui("Уведомления")}
            aria-label={ui("Уведомления")}
            onClick={() => open(ui("Уведомления"))}
          >
            <Bell />
            {count > 0 && <b>{count > 99 ? "99+" : count}</b>}
          </button>
          <ThemeButton />
          <button
            className="accountChip"
            aria-label={ui("Профиль")}
            onClick={() => open(ui("Настройки"))}
            title={user.name}
          >
            <i>{initials}</i>
            <b>{user.name}</b>
            <ChevronDown />
          </button>
        </header>
        {doc && !draft && (
          <div
            className={"docSticky" + (titleStuck ? " show" : "")}
            aria-hidden={!titleStuck}
          >
            <div className="docStickyInner">
              <FileText aria-hidden="true" />
              <span title={doc.v.title}>{doc.v.title}</span>
            </div>
          </div>
        )}
        <article
          inert={!!draft && busy}
          className={
            doc && !draft ? "document" : draft ? "compose" : "dashboard"
          }
        >
          {draft ? (
            <>
              <div className="editingPath">
                <Folder /> {space?.title} <ChevronRight /> {ui("Редактор")} </div>
              <div className="line fields">
                <label>{ui("Папка")} <input
                    list="folders"
                    placeholder={ui("Папка проекта")}
                    value={draft.folder}
                    onChange={(e) => update({ folder: e.target.value })}
                  />
                  <datalist id="folders">
                    {pathsFor(space.id).map((path) => (
                      <option key={path}>{path}</option>
                    ))}
                  </datalist>
                </label>
                <label>{ui("Теги")} <input
                    placeholder={ui("Через запятую")}
                    value={draft.tags || ""}
                    onChange={(e) => update({ tags: e.target.value })}
                  />
                </label>
                <label>{ui("Комментарий к версии")} <input
                    placeholder={ui("Что изменилось?")}
                    value={draft.note || ""}
                    onChange={(e) => update({ note: e.target.value })}
                  />
                </label>
              </div>
              <input
                className="title"
                autoFocus={!draft.title}
                placeholder={ui("Название документа")}
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
              />
              <small>
                {draft.hasMerges
                  ? ui("Объединённые ячейки преобразованы в обычные. Значения протянуты вниз по строкам, а при объединении по горизонтали оставлены в первом столбце группы. Проверьте шапку и итоговые суммы перед публикацией.")
                  : draft.format && draft.format !== "md"
                    ? ui("Проверьте результат перед публикацией. Excel и CSV переносятся как значения, DOC — как текст, DOCX — без изображений.")
                    : draft.source
                      ? ui("Исходный MD сохранится в истории. Проверьте разметку и локальные ссылки перед публикацией.")
                      : ui("Введите / в пустой строке для вставки блока. Черновики доступны только вам.")}
              </small>
              {draft.warnings?.length > 0 && (
                <details className="importWarnings" open>
                  <summary>{ui("Проверьте преобразования перед публикацией")}</summary>
                  <ul>
                    {draft.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
              {draft.source && <Diagnostics md={draft.source} />}
              <div className="line editModes">
                {[ui("Визуальный"), "Markdown", ui("Просмотр")].map((t) => (
                  <button
                    key={t}
                    aria-pressed={mode === t}
                    onClick={() => switchMode(t)}
                  >
                    {t}
                  </button>
                ))}
                <button
                  className="writerLaunch"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => launchWriter()}
                  disabled={busy}
                >
                  <ColorSparkles />{ui("AI-помощник")} </button>
                {undoAI?.id === draft.draftId && undoAI.after === draft.md && (
                  <button
                    onClick={() => {
                      update({ md: undoAI.before });
                      increment((i) => i + 1);
                      rememberAI(null);
                    }}
                  >{ui("Отменить правку AI")} </button>
                )}
                {features.extraAction?.(space, busy, () => save(draft, true))}
                <button onClick={() => open(ui("Шаблоны страниц"))}>
                  <Files />{ui("Шаблоны")} </button>
                <span />
                <button
                  className="syncState"
                  disabled={!status.startsWith(ui("Ошибка"))}
                  onClick={() => {
                    persist(draft);
                    flush();
                  }}
                >
                  {status}
                </button>
              </div>
              {mode === "Markdown" ? (
                <textarea
                  spellCheck={false}
                  ref={rawRef}
                  className="rawMD"
                  aria-label={ui("Исходный Markdown")}
                  value={draft.md}
                  onChange={(e) => update({ md: e.target.value })}
                />
              ) : mode === ui("Просмотр") ? (
                <Article
                  key={"preview" + draft.draftId + ":" + generation}
                  page={draft}
                />
              ) : (
                <Article
                  editorRef={editorRef}
                  assist={() => launchWriter()}
                  key={"edit" + draft.draftId + draft.rev + ":" + generation}
                  editing
                  docs={alive
                    .filter((d) => d.id !== draft.id)
                    .map((d) => ({
                      ...d,
                      path: [
                        spaces.find((s) => s.id === d.space)?.title,
                        d.folder,
                      ]
                        .filter(Boolean)
                        .join(" / "),
                    }))}
                  page={draft}
                  layoutKey={draft.id ? user.id + ":" + draft.id : null}
                  onChange={(md, columnSizes) => update({ md, columnSizes })}
                  upload={async (f) => {
                    uploadsInFlight.current++;
                    try {
                      if (f.size > 8000000) return notice(ui("Файл больше 8 МБ"));
                      const data = await new Promise((resolve) => {
                        const r = new FileReader();
                        r.onload = () => resolve(r.result.split(",")[1]);
                        r.readAsDataURL(f);
                      });
                      return (
                        "/api/file/" +
                        (
                          await api("upload", {
                            space: draft.space,
                            type: f.type,
                            data,
                          })
                        ).id
                      );
                    } finally {
                      uploadsInFlight.current--;
                    }
                  }}
                />
              )}
            </>
          ) : selected && !doc ? (
            <div className="nothing">
              {fetchError ? (
                <button onClick={() => repeat(retry + 1)}>
                  {fetchError} {ui("· Повторить")} </button>
              ) : (
                ui("Загрузка…")
              )}
            </div>
          ) : doc ? (
            <>
              <div className="line actions">
                <div className="crumb">
                  <button
                    className="backhome"
                    title={ui("На главную")}
                    onClick={() => home(0)}
                  >
                    <House />
                  </button>
                  <ChevronRight />
                  <button
                    className="gotoSpace"
                    onClick={() => {
                      enter(space.id);
                    }}
                  >
                    {space?.title}
                  </button>
                  {(draft || doc)?.folder && (
                    <>
                      <ChevronRight />
                      <button
                        className="gotoSpace"
                        onClick={() => enter(space.id, doc.folder)}
                      >
                        {doc.folder}
                      </button>
                    </>
                  )}
                  <ChevronRight />
                  <span
                    className="crumbCurrent"
                    aria-current="page"
                    title={doc.v.title}
                  >
                    {doc.v.title}
                  </span>
                </div>
                <span />
                <Icon
                  icon={Star}
                  active={saved}
                  label={saved ? ui("Убрать из избранного") : ui("В избранное")}
                  onClick={() => favorite(doc.id)}
                />
                <Icon
                  icon={Link2}
                  label={ui("Копировать ссылку")}
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      location.origin + "/#" + doc.id,
                    );
                    notice(ui("Ссылка скопирована"));
                  }}
                />
                <Icon
                  icon={Download}
                  label={ui("Скачать MD")}
                  onClick={async () =>
                    download((await api("page", { id: doc.id })).v)
                  }
                />
                {can && (
                  <>
                    <Icon
                      icon={Trash2}
                      label={ui("Удалить")}
                      onClick={() => trash(doc)}
                    />
                    <button onClick={showVersions}>
                      <History />{ui("История")} </button>
                    <button
                      className="outline"
                      onClick={() =>
                        begin({ ...doc, ...doc.v, note: "", source: undefined })
                      }
                    >
                      <Pencil />{ui("Редактировать")} </button>
                  </>
                )}
              </div>
              <h1>{doc.v.title}</h1>
              <div className="line meta">
                <i>{doc.v.by[0]}</i>
                {doc.v.by} <em /> {date(doc.v.date)} <em /> {ui("Версия")} {doc.rev} {ui("· Опубликовано")} {features.attribution?.(doc.v)}
                <button
                  className="writerLaunch"
                  onClick={() => launchWriter(true)}
                >
                  <ColorSparkles />{ui("Краткое содержание")} </button>
                <button
                  className="talk"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const selection = window.getSelection();
                    const text =
                      can &&
                      selection?.anchorNode &&
                      document
                        .querySelector(".document .reading")
                        ?.contains(selection.anchorNode)
                        ? selection.toString().trim().slice(0, 600)
                        : "";
                    openDiscussion(text);
                  }}
                >
                  <MessageSquare />{ui("Комментарии")} </button>
              </div>
              {!!doc.v.tags?.length && (
                <div className="tagRow">
                  {doc.v.tags.map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        search(t);
                        open(ui("Поиск"));
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <Contents key={"toc" + doc.id + doc.rev} id={doc.id} />
              <Article
                authorize={async () => {
                  const page = await api("page", { id: doc.id });
                  if (page.rev !== doc.rev || page.space !== doc.space)
                    throw Error(ui("Обновите документ"));
                }}
                layoutKey={user.id + ":" + doc.id}
                key={doc.id + doc.rev}
                displayedTitle={doc.v.title}
                page={doc.v}
              />
              <Related
                key={doc.id}
                id={doc.id}
                {...{ api, tick, go, spaces }}
              />
            </>
          ) : spaceRoute ? (
            activeSpace ? (
              <SpacePage
                key={id}
                space={activeSpace}
                api={api}
                paths={pathsFor(current)}
                manageFolder={(mode) => {
                  folderDialog(mode);
                  open(mode === "edit" ? ui("Изменить папку") : ui("Новая папка"));
                }}
                admin={user.admin}
                upload={choose}
                {...{
                  folder,
                  alive,
                  home,
                  enter,
                  go,
                  settings,
                  stars,
                  favorite,
                  notice,
                  drop,
                }}
              />
            ) : (
              <div className="nothing">
                <p>{ui("Пространство недоступно")}</p>
                <button onClick={() => home(0)}>{ui("На главную")}</button>
              </div>
            )
          ) : (
            <Home
              {...{
                spaces,
                alive,
                stars,
                go,
                settings,
                drop,
                recent,
                enter,
              }}
              key={tab}
              tab={tab}
              setTab={home}
              favorite={favorite}
              admin={user.admin}
              create={addSpace}
              upload={choose}
            />
          )}
        </article>
      </main>
      {modal && (
        <div className="veil" onMouseDown={() => open("")}>
          <section
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={modal}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="line">
              {preferencesChild && (
                <Icon
                  icon={ArrowLeft}
                  label={ui("К настройкам")}
                  onClick={() => open(ui("Настройки"))}
                />
              )}
              <h2>{modal}</h2>
              <span />
              <Icon icon={X} label={ui("Закрыть")} onClick={() => open("")} />
            </div>
            {modal === ui("AI-помощник") || modal === ui("Краткое содержание") ? (
              <Writer
                api={api}
                snapshot={writerSnapshot.current}
                apply={applyWriter}
                close={() => open("")}
              />
            ) : modal === ui("Загрузка документов") && batch ? (
              <BatchImport
                {...{ batch, api, begin, load, go }}
                space={spaces.find((s) => s.id === batch.space)}
                close={() => open("")}
              />
            ) : modal === ui("Спросить Doclio") ? (
              <Knowledge
                api={api}
                doc={doc}
                space={doc?.space ?? activeSpace?.id}
                docs={alive}
                visit={(x) => {
                  jump.current = x.section;
                  go(x.id);
                }}
              />
            ) : modal === ui("Резервное копирование и обслуживание") &&
              user.admin ? (
              <Maintenance api={api} refresh={refresh} />
            ) : modal === "Doclio AI" && user.admin ? (
              <AISettings api={api} />
            ) : features.hasDialog?.(modal) ? (
              features.dialog(modal, {
                api,
                tick,
                runtime: data.runtime,
                go,
                load,
                notice,
                spaces,
                edit: begin,
                me: user.id,
              })
            ) : modal === ui("Уведомления") ? (
              <>
                {user.admin && backupProblem && (
                  <button
                    className="backupAlert"
                    onClick={() => open(ui("Резервное копирование и обслуживание"))}
                  >{ui("Резервное копирование ·")} {backupProblem}
                  </button>
                )}
                <Alerts
                  {...{ api, tick, refresh }}
                  visit={(i) => {
                    if (i.thread && location.hash.slice(1) !== i.page)
                      noticeHash.current = i.page;
                    go(i.page);
                    if (i.thread) openDiscussion("", i.thread);
                  }}
                />
              </>
            ) : modal === ui("Комментарии") ? (
              doc ? (
                <Discussion
                  key={doc.id}
                  {...{ api, tick, refresh, doc, quote, thread }}
                />
              ) : (
                ui("Загрузка…")
              )
            ) : modal === ui("Шаблоны страниц") && draft ? (
              <Templates
                {...{ api, draft, space, notice }}
                apply={(changes) => {
                  update(changes);
                  increment((n) => n + 1);
                  open("");
                }}
              />
            ) : modal === ui("Смена пароля") ? (
              <Password
                api={api}
                done={() => {
                  open("");
                  notice(ui("Пароль изменён"));
                }}
              />
            ) : modal === ui("Новая папка") || modal === ui("Изменить папку") ? (
              <FolderForm
                space={activeSpace}
                path={folder}
                api={api}
                paths={pathsFor(current)}
                mode={folderMode}
                submit={async (b) => {
                  await api("folder", b);
                  await load();
                  enter(
                    current,
                    b.remove
                      ? folder.split("/").slice(0, -1).join("/")
                      : b.path,
                  );
                  notice(ui("Структура обновлена"));
                }}
              />
            ) : modal === ui("API и MCP") ? (<AgentSettings {...{api,spaces,notice}}/>) : modal === ui("Настройки") ? (
              <Preferences
                editing={!!draft}
                {...{
                  user,
                  initials,
                  spaces,
                  open,
                  access,
                  settings,
                  api,
                  load,
                  notice,
                  runtime: data.runtime,
                }}
                logout={async () => {
                  await api("logout");
                  location.reload();
                }}
              />
            ) : modal === ui("Новое пространство") ? (
              <form
                className="newSpace"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const title = e.currentTarget.elements.title.value.trim();
                  if (!title) return;
                  await api("space", { title });
                  await load();
                  open("");
                  notice(ui("Пространство создано"));
                }}
              >
                <label>{ui("Название")} <input
                    autoFocus
                    name="title"
                    required
                    maxLength={60}
                    placeholder={ui("Например, Платформа")}
                  />
                </label>
                <small>{ui("Иконку и права сотрудников можно изменить в настройках пространства.")} </small>
                <button className="primary">
                  <Plus />{ui("Создать пространство")} </button>
              </form>
            ) : modal === ui("Поиск") ? (
              <Finder
                {...{ api, alive, spaces, q, search }}
                folders={data.folders}
                go={(id, section) => {
                  jump.current = section;
                  go(id);
                }}
              />
            ) : modal === ui("Настройки пространства") ? (
              <Settings
                s={spaces.find((x) => x.id === setting.id) ?? setting}
                users={users}
                teams={teams}
                save={async (b) => {
                  await api("settings", b);
                  await load();
                  open("");
                  notice(ui("Настройки сохранены"));
                }}
              />
            ) : modal === ui("Выберите пространство") ? (
              <>
                <small>
                  {pending
                    ? pending.length === 1
                      ? pending[0].name
                      : (ui("Выбрано файлов ·") + " ") + pending.length
                    : ui("Новый документ")}
                </small>
                {writable.map((s) => (
                  <button
                    className="hit"
                    key={s.id}
                    onClick={() =>
                      pending ? importFiles(pending, s) : create(s)
                    }
                  >
                    <Badge n={num(s)} />
                    {s.title}
                  </button>
                ))}
                {!writable.length && ui("Нет прав на создание документов")}
              </>
            ) : modal === ui("Участники") && user.admin ? (
              <Management
                identityOptions={features.identityOptions?.(data)}
                api={api}
                people={users}
                teams={teams}
                spaces={spaces}
                me={user.id}
                reload={access}
                notice={notice}
              />
            ) : modal === ui("Конфликт черновика") && draft ? (
              <section>
                <p>{ui("В другой вкладке черновик изменили или удалили. Сохраните свою правку отдельно. Серверная версия останется без изменений.")} </p>
                {otherDraft && (
                  <>
                    <small>{ui("Удалённое — на сервере, добавленное — в вашей вкладке.")} </small>
                    <Changes left={otherDraft} right={draft} />
                  </>
                )}
                <button onClick={() => download(draft)}>{ui("Скачать мой Markdown")} </button>
                <button
                  className="primary"
                  onClick={async () => {
                    const copy = {
                      ...draft,
                      draftId: crypto.randomUUID(),
                      draftRev: 0,
                      recover: true,
                    };
                    begin(copy);
                    if (await flush()) {
                      localStorage.removeItem(key(draft));
                      notice(ui("Сохранён отдельный черновик"));
                    }
                  }}
                >{ui("Сохранить отдельный черновик")} </button>
              </section>
            ) : modal === ui("Черновики") ? (
              <>
                {mine.map((d) => (
                  <div className="line draftItem" key={d.key}>
                    <button
                      className="hit"
                      onClick={async () => {
                        const page =
                          d.local || (await api("resume", { key: d.key }));
                        begin({
                          ...page,
                          ...(d.local
                            ? { draftId: crypto.randomUUID(), draftRev: 0 }
                            : {}),
                          resume: true,
                          recover: !!d.local,
                        });
                        if (
                          d.k &&
                          (await flush()) &&
                          localStorage.getItem(d.k) === JSON.stringify(d.local)
                        )
                          localStorage.removeItem(d.k);
                      }}
                    >
                      <FilePenLine />
                      <span>
                        {d.title || ui("Без названия")}{d.agent&&<small>{ui("Агент ·")} {d.agent}</small>}
                        <small>
                          {spaces.find((s) => s.id === d.space)?.title} ·{" "}
                          {d.local ? ui("Локальная копия") : date(d.updated)}
                        </small>
                      </span>
                    </button>
                    <Icon
                      icon={Trash2}
                      label={ui("Удалить черновик")}
                      onClick={async () => {
                        if (!confirm(ui("Удалить черновик?"))) return;
                        if (!d.local)
                          try {
                            await api("discard", {
                              key: d.key,
                              draftRev: d.draftRev,
                            });
                          } catch (e) {
                            notice(e.message);
                          }
                        if (
                          d.k &&
                          localStorage.getItem(d.k) === JSON.stringify(d.local)
                        )
                          localStorage.removeItem(d.k);
                        drafts();
                      }}
                    />
                  </div>
                ))}
                {!mine.length && <p>{ui("Черновиков пока нет")}</p>}
              </>
            ) : modal === ui("Конфликт версий") && draft && conflict ? (
              <Merge
                mine={draft}
                current={conflict}
                apply={(p) => {
                  update(p);
                  switchMode("Markdown");
                  open("");
                  compare(null);
                }}
              />
            ) : modal === ui("История версий") && doc ? (
              <Review
                {...{ versions, a, b, A, B, doc, save, busy }}
                download={async (_, source = false) => {
                  try {
                    const rows = await api("history", {
                      space: doc.space,
                      id: doc.id,
                    });
                    if (!rows[a]) return notice(ui("Версия недоступна"));
                    download({
                      ...rows[a],
                      md: source ? rows[a].source : rows[a].md,
                    });
                  } catch (e) {
                    notice(e.message);
                  }
                }}
              />
            ) : modal === ui("Корзина") ? (
              <>
                {docs
                  .filter((d) => d.trash)
                  .map((d) => (
                    <button key={d.id} onClick={() => trash(d)}>
                      <RotateCcw />
                      {d.v.title} {ui("· Восстановить")} </button>
                  ))}
                {!docs.some((d) => d.trash) && ui("Корзина пуста")}
              </>
            ) : null}
          </section>
        </div>
      )}
      {err && <div className="toast">{err}</div>}
    </div>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
import "./workspace.css";

import "./refresh.css";

import "./navigation.css";

import "./modes.css";
