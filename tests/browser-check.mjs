/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { chromium } from "playwright";
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await launch(...args);
  const make = browser.newContext.bind(browser);
  browser.newContext = async (...opts) => {
    const context = await make({ locale: "ru-RU", ...opts[0] });
    context.on("weberror", (e) => {
      console.error("Ошибка страницы", e.error());
      process.exitCode = 1;
    });
    return context;
  };
  return browser;
};
