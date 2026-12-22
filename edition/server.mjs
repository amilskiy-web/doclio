/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Reject incompatible writes from other clients.
export const edition = {
  name: "community",
  beforeWrite(a, b, u, sql, check) {
    check(
      ![
        "reviewPolicy",
        "stats",
        "proposals",
        "proposal",
        "submit",
        "decide",
      ].includes(a),
      "Функция недоступна в этой редакции",
      404,
    );
    check(
      !(a === "user" && b.domain) &&
        !(a === "settings" && Object.hasOwn(b, "moderated")),
      "Параметр недоступен в этой редакции",
      400,
    );
  },
};
