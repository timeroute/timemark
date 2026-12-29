// A parsed note as one self-contained HTML page in a preview style.
import type { TextViewBlock, TextViewDocument, TextViewInline } from "nsh/base";
import type { Look } from "./appearance";
import { alertColor, highlight, type Paper, paperFont, scaled } from "./paper";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (text: string) => text.replace(/[&<>"]/g, (ch) => ESCAPES[ch]);
const safeUrl = (url: string) => {
  const bare = url.replace(/[\x00-\x20]/g, "");
  return !/^[a-z][a-z0-9+.-]*:/i.test(bare) || /^(https?|mailto):/i.test(bare);
};

const TAGS = { strong: "strong", emphasis: "em", strikethrough: "del", underline: "u", superscript: "sup", subscript: "sub", small: "small" };

function inline(content: TextViewInline[]): string {
  return content
    .map((node) => {
      switch (node.type) {
        case "text": return esc(node.text);
        case "code": case "math": return `<code>${esc(node.type === "code" ? node.code : node.tex)}</code>`;
        case "keyboard": return `<kbd>${esc(node.text)}</kbd>`;
        case "highlight": return `<mark>${inline(node.content)}</mark>`;
        case "textStyle":
          return /^[#\w(),.% -]+$/.test(node.color ?? "") ? `<span style="color:${node.color}">${inline(node.content)}</span>` : inline(node.content);
        case "link":
          return safeUrl(node.url) ? `<a href="${esc(node.url)}"${node.title ? ` title="${esc(node.title)}"` : ""}>${inline(node.content)}</a>` : inline(node.content);
        case "image":
          if (!safeUrl(node.src) && !/^data:image\//i.test(node.src)) return esc(node.alt ?? "");
          return `<img src="${esc(node.src)}" alt="${esc(node.alt ?? "")}"${node.width ? ` width="${esc(String(node.width))}"` : ""}>`;
        case "break": return "<br>";
        case "footnoteReference": return `<sup><a href="#footnote-${node.index}">${node.index}</a></sup>`;
        case "custom": return node.content?.length ? inline(node.content) : esc(node.text ?? "");
        default: return `<${TAGS[node.type]}>${inline(node.content)}</${TAGS[node.type]}>`;
      }
    })
    .join("");
}

function blocks(list: TextViewBlock[], p: Paper, tight = false): string {
  return list
    .map((block) => {
      switch (block.type) {
        case "paragraph": {
          const body = inline(block.content);
          return tight ? body : `<p${block.align ? ` style="text-align:${block.align}"` : ""}>${body}</p>`;
        }
        case "heading":
          return `<h${block.level}${block.anchor ? ` id="${esc(block.anchor)}"` : ""}>${inline(block.content)}</h${block.level}>`;
        case "blockquote":
          return block.alert
            ? `<aside style="--c:${alertColor(p, block.alert)}">${blocks(block.children, p)}</aside>`
            : `<blockquote>${blocks(block.children, p)}</blockquote>`;
        case "list": {
          const tag = block.ordered ? "ol" : "ul";
          const items = block.items.map((item) => {
            const body = blocks(item.children, p, !block.loose);
            if (item.checked == null) return `<li>${body}</li>`;
            return `<li class="task${item.checked ? " done" : ""}"><input type="checkbox" disabled${item.checked ? " checked" : ""}> <span>${body}</span></li>`;
          });
          return `<${tag}${block.ordered && block.start != null && block.start !== 1 ? ` start="${block.start}"` : ""}>${items.join("")}</${tag}>`;
        }
        case "codeBlock":
          return `<pre><code>${highlight(block.code, block.language, p).map(([t, c]) => (c ? `<span style="color:${c}">${esc(t)}</span>` : esc(t))).join("")}</code></pre>`;
        case "math": return `<pre><code>${esc(block.tex)}</code></pre>`;
        case "table": {
          const row = (cells: typeof block.head, tag: string) =>
            `<tr>${cells.map((cell, i) => {
              const align = block.align?.[i];
              return `<${tag}${align && align !== "none" ? ` style="text-align:${align}"` : ""}>${inline(cell.content)}</${tag}>`;
            }).join("")}</tr>`;
          return `<table>${block.head.length ? `<thead>${row(block.head, "th")}</thead>` : ""}<tbody>${(block.rows ?? []).map((r) => row(r, "td")).join("")}</tbody></table>`;
        }
        case "rule": return "<hr>";
        case "details": return `<details${block.open ? " open" : ""}><summary>${inline(block.summary)}</summary>${blocks(block.children, p)}</details>`;
        case "custom": return block.children?.length ? blocks(block.children, p) : `<p>${esc(block.text ?? "")}</p>`;
      }
    })
    .join("\n");
}

export function toHtml(doc: TextViewDocument, title: string, look: Look, p: Paper) {
  const plain = p.id === "default";
  const marks = {
    plain: "",
    rule: `border-bottom:1px solid ${p.line};padding-bottom:6px`,
    bar: `border-left:4px solid ${p.accent};padding-left:10px`,
    pill: `background:${p.accent}24;border-radius:8px;padding:4px 12px`,
  };
  const css = `body{margin:0;background:${p.bg};color:${p.ink};font:${scaled(look, 15)}px/${(look.line_spacing + 0.1).toFixed(1)} ${paperFont(look, p)};-webkit-print-color-adjust:exact;print-color-adjust:exact;color-scheme:${p.dark ? "dark" : "light"}}
main{max-width:720px;margin:0 auto;padding:40px 24px;overflow-wrap:break-word}
h1,h2,h3,h4,h5,h6{color:${p.heading};line-height:1.35;margin:1.5em 0 .6em}
h1{font-size:${scaled(look, 27)}px;${p.centered ? "text-align:center" : ""}}h2{font-size:${scaled(look, 20)}px;${marks[p.mark]}}h3{font-size:${scaled(look, 17)}px}
h4,h5,h6{font-size:1em}main>:first-child{margin-top:0}p,ul,ol,pre,table,blockquote,aside{margin:0 0 .8em}
a{color:${p.accent}}li::marker{color:${plain ? p.muted : p.accent}}li.task{list-style:none;margin-left:-1.3em}li.done>span{color:${p.muted};text-decoration:line-through}
blockquote{padding:${plain ? "0 14px" : "8px 14px"};border-left:3px solid ${plain ? p.line : `${p.accent}99`};color:${p.muted};${plain ? "" : `background:${p.accent}10;`}}
blockquote>:last-child,aside>:last-child,li>p:last-child{margin-bottom:0}
aside{padding:12px 16px;border:1px solid var(--c);border-radius:8px}
code,kbd,pre{font-family:monospace;font-size:${scaled(look, 13)}px}:not(pre)>code,kbd{padding:.15em .35em;border-radius:4px;background:${plain ? p.fill : `${p.accent}1c`};color:${plain ? p.ink : p.accent}}
pre{background:${p.fill};border:1px solid ${p.line};border-radius:8px;padding:14px 16px;overflow:auto;line-height:1.6}
table{border-collapse:collapse;width:100%}th,td{border:1px solid ${p.line};padding:8px 12px;text-align:left}th{background:${p.fill};color:${p.heading}}
hr{border:0;border-top:1px solid ${p.line};margin:1.6em 0}img{max-width:100%}footer{color:${p.muted};font-size:.87em}`;
  const notes = doc.footnotes?.length
    ? `<hr><footer><ol>${doc.footnotes.map((n) => `<li id="footnote-${n.index}">${blocks(n.children, p, true)}</li>`).join("")}</ol></footer>`
    : "";
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${esc(title)}</title>\n<style>\n${css}\n</style>\n</head>\n<body><main>\n${blocks(doc.blocks, p)}\n${notes}</main></body>\n</html>\n`;
}
