/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
const self = fileURLToPath(import.meta.url);
const max = 8000000,
  expanded = 32 * 1024 * 1024;
let active = 0;
export async function importDocument(ext, data) {
  if (!["xlsx", "docx", "doc", "csv"].includes(ext) || typeof data !== "string")
    throw Error("Неизвестный формат файла");
  if (Buffer.byteLength(data, "base64") > max)
    throw Error("Размер файла превышает 8 МБ");
  if (active >= 2)
    throw Error("Идёт обработка других файлов. Повторите позже.");
  active++;
  try {
    return await new Promise((resolve, reject) => {
      const child = fork(self, ["convert"], {
        execArgv: ["--max-old-space-size=256"],
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      const timer = setTimeout(() => {
        reject(Error("Превышено время импорта. Разделите файл."));
        child.kill();
      }, 20000);
      child.once("error", reject);
      child.once("exit", () => {
        clearTimeout(timer);
        reject(
          Error("Не удалось обработать файл в пределах доступной памяти."),
        );
      });
      child.once("message", (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(Error(msg.error));
        else resolve(msg);
        child.kill();
      });
      child.send({ ext, data }, (e) => {
        if (e) {
          reject(e);
          child.kill();
        }
      });
    });
  } finally {
    active--;
  }
}
async function preflight(buffer) {
  const { default: zip } = await import("yauzl");
  await new Promise((resolve, reject) => {
    zip.fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: true },
      (err, archive) => {
        if (err) return reject(err);
        let total = 0;
        const fail = () => {
          archive.close();
          reject(
            Error(
              "Архив повреждён или превышает лимит 32 МиБ и 2000 элементов.",
            ),
          );
        };
        if (archive.entryCount > 2000) return fail();
        archive.on("error", fail);
        archive.on("end", resolve);
        archive.on("entry", (entry) => {
          if (entry.uncompressedSize > expanded - total || entry.isEncrypted())
            return fail();
          archive.openReadStream(entry, (error, stream) => {
            if (error) return fail();
            stream.on("data", (chunk) => {
              total += chunk.length;
              if (total > expanded) {
                stream.destroy();
                fail();
              }
            });
            stream.once("error", fail);
            stream.once("end", () => archive.readEntry());
          });
        });
        archive.readEntry();
      },
    );
  });
}
if (process.argv[1] === self && process.argv[2] === "convert" && process.send)
  process.once("message", async ({ ext, data }) => {
    try {
      const buffer = Buffer.from(data, "base64");
      if (ext === "xlsx" || ext === "docx") await preflight(buffer);
      const { convert } = await import("./convert.mjs");
      const info = {};
      const md = await convert(ext, buffer, info);
      if (Buffer.byteLength(md) > 2500000)
        throw Error("Результат слишком большой. Разделите файл.");
      process.send({ md, ...info });
    } catch (e) {
      process.send({ error: e.message || "Ошибка обработки файла" });
    }
  });
