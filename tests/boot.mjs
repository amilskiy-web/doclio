/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
if (!/^(checks|search_checks|editions)_\d+$/.test(process.env.TEST_DB))
  throw Error("Only temporary databases");
process.env.DB_APP_PASSWORD = crypto.randomUUID();
const { execFileSync } = await import("node:child_process");
execFileSync(process.execPath, ["migrate.mjs"], {
  stdio: ["ignore", "ignore", "inherit"],
});
await import("../server.mjs");
