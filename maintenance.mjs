/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import path from "node:path";
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { createHash, randomUUID } from "node:crypto";
import { config } from "./database.mjs";

export const maintenanceSchema = `
create table maintenance_policy(singleton boolean primary key check(singleton),revision int not null,settings jsonb not null,due timestamptz);
create table maintenance_jobs(id uuid primary key,kind text not null,actor int,folder text not null,filename text not null,started timestamptz default now(),finished timestamptz,bytes bigint,digest text,problem text,removed timestamptz);
create index maintenance_recent on maintenance_jobs(started desc);
`;
const container = !!process.env.CONTAINER,
  windows = process.platform === "win32";
const root = container ? "/backups" : path.resolve("backups");
const defaults = {
  folder: root,
  frequency: "off",
  time: "02:00",
  day: 1,
  days: 0,
};
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const inside = (base, p) => {
  const rel = path.relative(base, p);
  return (
    !rel ||
    (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep))
  );
};
export function folderPath(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 900 ||
    /[\x00-\x1f]/.test(value)
  )
    fail("Укажите путь к папке на сервере");
  const name = value.trim();
  if (!path.isAbsolute(name) || name.split(/[\\/]/).includes(".."))
    fail("Нужен абсолютный путь без переходов ..");
  if (
    windows &&
    (!/^(?:[a-z]:[\\/]|\\\\[^\\/:?*.][^\\/:?*]*\\[^\\/:?*]+)/i.test(name) ||
      /[:*?"<>|]/.test(name.replace(/^[a-z]:/i, "")))
  )
    fail("Укажите диск или сетевую папку в формате UNC");
  const p = path.resolve(name);
  if (container && !inside(root, p))
    fail("В контейнере используйте /backups или его подпапку");
  if (inside(path.resolve("dist"), p) || inside(path.resolve("public"), p))
    fail("Нельзя хранить архивы в публичной папке");
  return p;
}
function validate(b) {
  const { frequency, time, day, days } = b;
  if (
    !["off", "daily", "weekly"].includes(frequency) ||
    typeof time !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    !Number.isInteger(day) ||
    day < 0 ||
    day > 6 ||
    !Number.isInteger(days) ||
    days < 0 ||
    days > 3650
  )
    fail("Проверьте параметры расписания и срок хранения");
  return { folder: folderPath(b.folder), frequency, time, day, days };
}
export function nextRun(s, now = new Date()) {
  if (s.frequency === "off") return null;
  const d = new Date(now);
  d.setHours(...s.time.split(":").map(Number), 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  if (s.frequency === "weekly")
    d.setDate(d.getDate() + ((7 + s.day - d.getDay()) % 7));
  return d;
}
function reason(e) {
  if (e.status) return e.message;
  if (e.code === "ENOSPC") return "Недостаточно свободного места";
  if (e.code === "ENOENT")
    return "Папка или архив не найдены. Проверьте путь и подключение.";
  if (["EPERM", "EACCES", "EROFS"].includes(e.code))
    return "Нет доступа к папке. Проверьте права учётной записи сервера.";
  return "Не удалось обработать архив. Проверьте носитель и доступ к PostgreSQL.";
}
async function directory(folder, probe = false) {
  const p = folderPath(folder);
  if (p === root && !container)
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const real = folderPath(await fs.realpath(p));
  if ((await fs.lstat(p)).isSymbolicLink() || (container && real !== p))
    fail("Выберите папку напрямую, без символических ссылок");
  if (!(await fs.stat(real)).isDirectory())
    fail("Путь должен указывать на папку");
  if (probe) {
    const f = path.join(real, ".doclio-test-" + randomUUID());
    const handle = await fs.open(f, "wx", 0o600);
    try {
      await handle.writeFile("ok");
      await handle.sync();
    } finally {
      await handle.close();
      await fs.unlink(f);
    }
  }
  const stat = await fs.statfs(real).catch(() => null);
  return stat ? stat.bavail * stat.bsize : null;
}
async function timeout(p) {
  let timer;
  try {
    return await Promise.race([
      p,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              Object.assign(Error("Папка не отвечает. Проверьте сеть."), {
                status: 408,
              }),
            ),
          12000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function tool(binary, args, file) {
  const input = binary === "pg_restore";
  const env = container
    ? { PATH: process.env.PATH, PGPASSWORD: config().password }
    : { ...process.env, DB_PASSWORD: "unused" };
  const child = spawn(
    container ? binary : "docker",
    container ? args : ["compose", "exec", "-T", "db", binary, ...args],
    {
      env,
      windowsHide: true,
      stdio: [input ? "pipe" : "ignore", input ? "ignore" : "pipe", "ignore"],
      timeout: 3600000,
    },
  );
  try {
    await Promise.all([
      new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) =>
          code === 0
            ? resolve()
            : reject(
                Object.assign(
                  Error(
                    input
                      ? "PostgreSQL не смог прочитать архив"
                      : "Ошибка pg_dump. Проверьте доступ к базе и Docker.",
                  ),
                  { status: 500 },
                ),
              ),
        );
      }),
      input
        ? pipeline(createReadStream(file), child.stdin)
        : pipeline(
            child.stdout,
            createWriteStream(file, { flags: "wx", mode: 0o600 }),
          ),
    ]);
  } catch (e) {
    child.kill();
    throw e;
  }
}
async function hash(file) {
  const h = createHash("sha256");
  for await (const buf of createReadStream(file)) h.update(buf);
  return h.digest("hex");
}
async function checkFiles(file, digest) {
  if (
    !(await fs.lstat(file)).isFile() ||
    !(await fs.lstat(file + ".sha256")).isFile() ||
    (await fs.stat(file + ".sha256")).size > 128 ||
    (await fs.readFile(file + ".sha256", "ascii")).trim() !== digest ||
    (await hash(file)) !== digest
  )
    fail("Контрольная сумма не совпадает. Сохраните другую копию.");
}
async function archive(job) {
  const file = path.join(job.folder, job.filename);
  await directory(job.folder, true);
  if (job.kind === "verify") {
    await checkFiles(file, job.digest);
    await tool("pg_restore", ["--file=/dev/null"], file);
    return { bytes: (await fs.stat(file)).size, digest: job.digest };
  }
  const temp = file + ".partial";
  const c = config();
  try {
    await tool(
      "pg_dump",
      [
        ...(container ? ["-h", "db"] : []),
        "-U",
        c.user,
        "-Fc",
        "--no-acl",
        "--exclude-table-data=maintenance_policy",
        "--exclude-table-data=maintenance_jobs",
        c.database,
      ],
      temp,
    );
    const handle = await fs.open(temp, "r+");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
    const digest = await hash(temp);
    await tool("pg_restore", ["--file=/dev/null"], temp);
    await fs.writeFile(file + ".sha256", digest + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await fs.rename(temp, file);
    await checkFiles(file, digest);
    return { digest, bytes: (await fs.stat(file)).size };
  } finally {
    await fs.unlink(temp).catch(() => {});
  }
}

const policy = async (sql) =>
  (
    await sql(
      "select revision,settings,due from maintenance_policy where singleton",
    )
  )[0] || { revision: 0, settings: defaults, due: null };
const validName = (name) =>
  /^doclio-\d{8}T\d{6}Z-[0-9a-f-]{36}\.dump$/.test(name);
async function prune(sql, s) {
  if (!s.days) return;
  const old = await sql(
    "select id,filename,digest from maintenance_jobs where folder=$1 and kind='schedule' and finished is not null and digest is not null and problem is null and removed is null and finished<now()-$2*interval '1 day'",
    s.folder,
    s.days,
  );
  for (const row of old) {
    if (!validName(row.filename)) continue;
    const f = path.join(s.folder, row.filename);
    await checkFiles(f, row.digest);
    await fs.unlink(f);
    await fs.unlink(f + ".sha256");
    await sql(
      "update maintenance_jobs set removed=now() where filename=$1 and folder=$2",
      row.filename,
      s.folder,
    );
  }
}
export function maintenance(db, query) {
  async function locked(fn) {
    const client = await db.connect();
    const sql = async (q, ...args) => (await client.query(q, args)).rows;
    let running = false;
    try {
      if (!(await sql("select pg_try_advisory_lock(7162026) ok"))[0].ok)
        fail("Операция уже выполняется", 409);
      await sql(
        "update maintenance_jobs set finished=now(),problem='Сервер был остановлен до завершения' where finished is null",
      );
      const p = await policy(sql);
      const res = await fn(sql, p);
      if (typeof res !== "function") return res;
      running = true;
      setImmediate(() =>
        res()
          .catch(() => console.error("Ошибка записи состояния копирования"))
          .finally(() => client.release(true)),
      );
      return { started: true };
    } finally {
      if (!running) client.release(true);
    }
  }
  async function start(kind, b = {}, actor = null) {
    return locked(async (sql, p) => {
      const s = validate(p.settings);
      const id = randomUUID();
      let filename =
        "doclio-" +
        new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) +
        "Z-" +
        id +
        ".dump";
      let folder = s.folder,
        digest = null;
      if (kind === "schedule") {
        if (!p.due || p.due > new Date() || s.frequency === "off") return;
      } else if (kind === "verify") {
        const [source] = await sql(
          "select folder,filename,digest from maintenance_jobs where id::text=$1 and digest is not null and removed is null and kind<>'verify'",
          b.id,
        );
        if (!source || !validName(source.filename)) fail("Архив недоступен");
        ({ folder, filename, digest } = source);
      } else if (p.revision !== b.revision)
        fail("Настройки изменились. Откройте раздел заново.", 409);
      await sql("begin");
      await sql(
        "insert into maintenance_jobs(id,kind,actor,folder,filename) values($1,$2,$3,$4,$5)",
        id,
        kind,
        actor,
        folder,
        filename,
      );
      if (kind === "schedule")
        await sql("update maintenance_policy set due=$1", nextRun(s));
      await sql("commit");
      return async () => {
        let data = {},
          problem = null;
        try {
          data = await archive({ kind, folder, filename, digest });
          if (kind === "schedule") await prune(sql, s);
        } catch (e) {
          problem =
            (data.digest ? "Копия создана, ошибка очистки. " : "") + reason(e);
        }
        await sql(
          "update maintenance_jobs set finished=now(),bytes=$2,digest=$3,problem=$4 where id=$1",
          id,
          data.bytes,
          data.digest,
          problem,
        );
      };
    });
  }
  async function schedule() {
    const p = await policy(query);
    if (p.due && p.due <= new Date()) await start("schedule");
  }
  const tick = () =>
    schedule().catch((e) => {
      if (e.status !== 409) console.error("Ошибка планировщика копий");
    });
  locked(async () => {}).catch(() => {});
  setInterval(tick, 30000).unref();
  tick();
  return async (action, b, actor) => {
    if (action === "backupStatus") {
      const p = await policy(query);
      const [stats] = await query(
        "select pg_database_size(current_database())::float8 as size,coalesce((select sum(bytes) from maintenance_jobs where removed is null and kind<>'verify'),0)::float8 as total",
      );
      const jobs = await query(
        "select j.*,p.name from maintenance_jobs j left join people p on j.actor=p.id order by started desc limit 100",
      );
      return {
        ...p,
        ...stats,
        jobs,
        container,
        windows,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
    }
    if (action === "backupRun") return start("manual", b, actor);
    if (action === "backupVerify") return start("verify", b, actor);
    if (action === "backupCheck" || action === "backupSave") {
      const settings = validate(b);
      if (
        action === "backupCheck" ||
        settings.frequency !== "off" ||
        (await policy(query)).settings.folder !== settings.folder
      ) {
        let free;
        try {
          free = await timeout(directory(settings.folder, true));
        } catch (e) {
          fail(reason(e));
        }
        if (action === "backupCheck") return { free };
      }
      return locked(async (sql, p) => {
        if (p.revision !== b.revision)
          fail("Настройки изменились. Откройте раздел заново.", 409);
        await sql(
          "insert into maintenance_policy values(true,1,$1,$2) on conflict(singleton) do update set revision=maintenance_policy.revision+1,settings=excluded.settings,due=excluded.due",
          settings,
          nextRun(settings),
        );
        await sql(
          "insert into events(actor,action,detail) values($1,'backup.settings',$2)",
          actor,
          { frequency: settings.frequency, days: settings.days },
        );
        return { ok: true };
      });
    }
    fail("Неизвестное действие");
  };
}
