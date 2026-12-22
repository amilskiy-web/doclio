/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import React from "react";
import "./ai-markdown.css";
import { marked } from "marked";
import DOMPurify from "dompurify";

export function AiMarkdown({ text, className, sources, openSource }) {
  const fragment = React.useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }), {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: [
          "p",
          "strong",
          "em",
          "del",
          "ul",
          "ol",
          "li",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "blockquote",
          "pre",
          "code",
          "br",
          "hr",
          "table",
          "thead",
          "tbody",
          "th",
          "td",
          "tr",
        ],
        ALLOWED_ATTR: ["start"],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      }),
    [text],
  );

  // Resolve citations only in prose, never in code or in an unfinished stream.
  function render(node, key) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent;
      if (!sources || node.parentElement?.closest("code,pre")) return text;
      return text.split(/(\[\d+\])/).map((part, i) => {
        const source = i % 2 && sources[Number(part.slice(1, -1)) - 1];
        return source ? (
          <button
            type="button"
            key={i}
            title={source.title}
            onClick={() => openSource(source)}
          >
            {part}
          </button>
        ) : (
          part
        );
      });
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.localName;
    const props = { key };
    if (tag === "ol" && node.hasAttribute("start")) props.start = node.start;
    return React.createElement(
      tag,
      props,
      node.childNodes.length ? Array.from(node.childNodes, render) : undefined,
    );
  }
  return (
    <div className={"aiMarkdown " + className}>
      {Array.from(fragment.childNodes, render)}
    </div>
  );
}
