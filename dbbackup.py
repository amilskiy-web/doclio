"""PostgreSQL archives for Doclio. Only restore trusted archives."""
import argparse
import hashlib
import os
from pathlib import Path
import secrets
import subprocess
import time
from datetime import datetime, timezone


def digest(data):
    data.seek(0)
    h = hashlib.sha256()
    for block in iter(lambda: data.read(1024 * 1024), b""):
        h.update(block)
    data.seek(0)
    return h.hexdigest()


def sidecar(path):
    return path.with_name(path.name + ".sha256")


def backup(db, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".partial")
    if path.exists() or sidecar(path).exists():
        raise FileExistsError("Выберите новое имя архива")
    with part.open("x+b") as data:
        db("pg_dump", "-U", "postgres", "-Fc", "--no-acl", "--exclude-table-data=maintenance_policy",
           "--exclude-table-data=maintenance_jobs", "postgres", stdout=data)
        os.fsync(data.fileno())
        checksum = digest(data)
        db("pg_restore", "--list", stdin=data, stdout=subprocess.DEVNULL)
    with sidecar(path).open("x", encoding="ascii") as out:
        out.write(checksum + "\n")
        out.flush()
        os.fsync(out.fileno())
    # Publish only a complete archive and never overwrite a previous backup.
    if os.name == 'nt':
        part.rename(path)
    else:
        os.link(part, path)
        part.unlink()
    print("Резервная копия", path, "SHA-256", checksum)


def sql(db, statement):
    return db("psql", "-X", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
              "-Atc", statement, stdout=subprocess.PIPE).stdout.strip()


def restore(db, path, legacy=False):
    with path.open("rb") as data:
        if not legacy or sidecar(path).exists():
            if digest(data) != sidecar(path).read_text(encoding="ascii").strip():
                raise ValueError("Контрольная сумма архива не совпадает")
        if sql(db, "select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='public'") != b"0":
            raise ValueError("Восстановление разрешено только в пустую базу")
        db("pg_restore", "-U", "postgres", "--single-transaction", "--no-owner",
           "--no-acl", "-d", "postgres", stdin=data)
    sql(db, "delete from sessions")
    print("Восстановление завершено. Активные сеансы сброшены.")


def verify(path, legacy=False):
    name = "doclio-verify-" + secrets.token_hex(8)
    subprocess.run(["docker", "run", "--rm", "-d", "--network", "none", "--name", name,
                    "-e", "POSTGRES_PASSWORD=" + secrets.token_hex(32),
                    "postgres:16-alpine"], check=True, stdout=subprocess.DEVNULL)
    def isolated(*args, **kwargs):
        return subprocess.run(["docker", "exec", "-i", name, *args], check=True, **kwargs)
    try:
        for _ in range(60):
            if subprocess.run(["docker", "exec", name, "pg_isready", "-h", "127.0.0.1",
                               "-U", "postgres"], stdout=subprocess.DEVNULL).returncode == 0:
                break
            time.sleep(1)
        else:
            raise TimeoutError("PostgreSQL не запустился")
        restore(isolated, path, legacy)
        if sql(isolated, """select count(*) from pages p where rev <> jsonb_array_length(versions)
            or not exists (select 1 from catalogue c where c.id=p.id and c.body=p.versions->-1->>'md')""") != b"0":
            raise ValueError("Нарушена целостность версий или индекса")
        if sql(isolated, """select count(*) from page_files f left join uploads u on u.id=f.upload
                             where u.id is null""") != b"0":
            raise ValueError("Отсутствуют вложения")
        print("Контрольное восстановление в изолированной БД прошло успешно.")
    finally:
        subprocess.run(["docker", "rm", "-fv", name], check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["backup", "verify", "restore"])
    parser.add_argument("file", type=Path, nargs="?")
    parser.add_argument("--legacy", action="store_true", help="Доверенный старый архив без SHA-256")
    args = parser.parse_args()
    compose = ["docker", "compose"]
    def local(*cmd, **kwargs):
        return subprocess.run([*compose, "exec", "-T", "db", *cmd], check=True, **kwargs)
    if args.action == "backup":
        path = args.file or Path("backups", datetime.now(timezone.utc).strftime("doclio-%Y%m%d-%H%M%SZ.dump"))
        backup(local, path)
        verify(path)
    elif not args.file:
        parser.error("Укажите путь к архиву")
    elif args.action == "verify":
        verify(args.file, args.legacy)
    else:
        if b"app" in subprocess.check_output([*compose, "--profile", "full", "ps", "--services", "--status", "running"]).splitlines():
            parser.error("Сначала остановите приложение")
        restore(local, args.file, args.legacy)
