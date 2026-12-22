/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4177";
function client() {
  let cookie = "";
  return async (a, b = {}, status = 200) => {
    let r = await fetch(origin + "/api/" + a, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    if (r.headers.get("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    const v = await r.json();
    assert.equal(r.status, status, JSON.stringify(v).slice(0, 100));
    return v;
  };
}
const admin = client(),
  reader = client();
await admin("login", { login: "test", password: "integration-35742" });
const login = "u" + Date.now(),
  password = crypto.randomUUID();
await admin("user", { login, password, name: "Читатель" });
await reader("login", { login, password });
assert((await reader("init")).user.must_change);
await reader("save", {}, 403);
await reader("password", { current: password, password: crypto.randomUUID() });
const person = (await admin("users")).at(-1).id,
  space = (await admin("init")).spaces[0].id;
assert.equal((await reader("init")).docs.length, 0);
await admin("role", { person, space, role: "reader" });
const docs = (await reader("init")).docs;
assert(docs.length && docs.every((d) => d.space === space));
for (const action of ["aiSettings", "aiSave", "aiModels", "aiProbe"])
  await reader(action, {}, 403);
await reader("history", docs[0], 403);
await reader("save", { ...docs[0], ...docs[0].v }, 403);
await admin("role", { person, space, role: "" });
assert.equal((await reader("init")).docs.length, 0);
console.log("role isolation OK");

