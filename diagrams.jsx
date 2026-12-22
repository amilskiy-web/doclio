/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ui } from "./locale.mjs";
import DOMPurify from "dompurify";
let engine;
async function draw(pre, code) {
  const figure = document.createElement("figure");
  figure.className = "diagram";
  const caption = document.createElement("figcaption");
  caption.textContent = ui("Mermaid · построение…");
  figure.append(caption);
  pre.before(figure);
  const details = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = ui("Исходный код Mermaid");
  figure.append(details);
  details.append(summary, pre);
  try {
    if (code.length > 24000 || /^\s*(---|%%\{|click\s|link\s)/im.test(code))
      throw Error();
    engine ??= import("mermaid").then(({ default: m }) => {
      m.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        htmlLabels: false,
        flowchart: { htmlLabels: false },
        maxEdges: 400,
        maxTextSize: 24000,
        suppressErrorRendering: true,
      });
      return m;
    });
    const m = await engine;
    if (!figure.isConnected) return;
    const { svg } = await m.render(
      "g" + crypto.randomUUID().replaceAll("-", ""),
      code,
    );
    const clean = DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        "foreignObject",
        "script",
        "iframe",
        "image",
        "a",
        "animate",
        "set",
      ],
    });
    const image = new Image();
    image.alt = ui("Диаграмма Mermaid");
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(clean);
    await image.decode();
    caption.replaceWith(image);
  } catch {
    caption.textContent =
      ui("Не удалось построить схему. Проверьте синтаксис Mermaid и размер блока.");
    details.open = true;
  }
}
export function diagrams(view) {
  for (const code of view.querySelectorAll("pre code.language-mermaid"))
    draw(code.parentElement, code.textContent);
}
