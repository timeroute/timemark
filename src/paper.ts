// The styles the preview page can take, shared by the preview and the exports.
import { type Message, msg } from "./i18n";
import type { TextStyle } from "nsh";
import type { TextViewBlock, TextViewDocument, TextViewInline, TextViewStyles } from "nsh/base";
import base from "../theme.json";
import { accentColors, cssFamily, DEFAULT_LOOK, hex, type Look, previewStyles } from "./appearance";

export interface Paper {
  id: string;
  name: Message;
  dark: boolean;
  /** The page. */
  bg: string;
  /** Body text. */
  ink: string;
  /** Quotes and secondary text. */
  muted: string;
  heading: string;
  accent: string;
  /** Code, quotes and table heads. */
  fill: string;
  line: string;
  font: "sans-serif" | "serif";
  /** The decoration of second-level headings. */
  mark: "plain" | "rule" | "bar" | "pill";
  centered?: boolean;
}

type Colors = [bg: string, ink: string, muted: string, heading: string, accent: string, fill: string, line: string];

const paper = (id: string, name: Message, [bg, ink, muted, heading, accent, fill, line]: Colors, extra: Partial<Paper> = {}): Paper => ({
  id, name, dark: false, bg, ink, muted, heading, accent, fill, line, font: "sans-serif", mark: "plain", ...extra,
});

/** The fixed styles; "default" follows the app's own theme. */
export const PAPERS: Paper[] = [
  paper("xuan", msg("宣纸"), ["#f5eedc", "#3b3127", "#7a6a55", "#2a2118", "#a63d2f", "#ebe0c6", "#d6c6a5"], { font: "serif", mark: "rule", centered: true }),
  paper("yuanshan", msg("远山蓝"), ["#eef3f8", "#2c3e50", "#5d7389", "#1f4e79", "#2f6690", "#dfe9f2", "#c2d3e3"], { mark: "bar" }),
  paper("fendai", msg("粉黛"), ["#fbf0f1", "#4a3a43", "#8a6f7d", "#5a3d55", "#b0577a", "#f4dfe4", "#e6c7d0"], { mark: "pill", centered: true }),
  paper("zhuying", msg("竹影"), ["#eef4ea", "#2f3d2f", "#667a62", "#24512f", "#3f7d4e", "#dfe9d8", "#c5d6bc"], { mark: "bar" }),
  paper("shuang", msg("霜白"), ["#ffffff", "#24292f", "#656d76", "#111111", "#3b5bdb", "#f4f5f7", "#dcdfe4"], { mark: "rule" }),
  paper("moye", msg("墨夜"), ["#191c22", "#cfd3da", "#8f97a5", "#e8e2d0", "#c9a86a", "#23272f", "#363c47"], { dark: true, mark: "rule" }),
];

export const PAPER_CHOICES = [{ id: "default", name: msg("默认") }, ...PAPERS.map(({ id, name }) => ({ id, name }))];

export const chosenPaper = (look: Look) => PAPERS.find((p) => p.id === look.preview_style);

const tint = (color: string, alpha: string) => color + alpha;

/** The page in effect: the chosen style, else the app's theme in `scheme`. */
export function paperFor(look: Look, scheme: "light" | "dark", id = look.preview_style): Paper {
  const found = PAPERS.find((p) => p.id === id);
  if (found) return found;
  const vars = base.cssVars[scheme];
  const [light, dark] = accentColors(look.accent);
  return paper("default", msg("默认"), [
    vars.background, vars.foreground, vars["muted-foreground"], vars.foreground,
    hex(scheme === "dark" ? dark : light), vars.muted, vars.border,
  ], { dark: scheme === "dark" });
}

const SERIF =
  process.platform === "macos" ? '"Songti SC", serif'
  : process.platform === "windows" ? '"SimSun", serif'
  : '"Noto Serif CJK SC", "Source Han Serif SC", serif';

export function paperFont(look: Look, style: Paper) {
  const own = look.editor_font || (style.id === "default" || style.font === "sans-serif" ? look.ui_font : "");
  if (own) return cssFamily(own);
  return style.font === "serif" ? SERIF : "sans-serif";
}

export const scaled = (look: Look, size: number) => Math.round((size * look.editor_size) / DEFAULT_LOOK.editor_size);

const ALERTS = {
  note: ["#0969da", "#4493f8"],
  tip: ["#1a7f37", "#3fb950"],
  important: ["#8250df", "#ab7df8"],
  warning: ["#9a6700", "#d29922"],
  caution: ["#cf222e", "#f85149"],
} as const;

export const alertColor = (style: Paper, kind: keyof typeof ALERTS) => ALERTS[kind][style.dark ? 1 : 0];

export function styledPreview(look: Look): TextViewStyles {
  const styles = previewStyles(look);
  const p = chosenPaper(look);
  if (!p) return styles;
  const h1: TextStyle = { ...(styles.heading1 as TextStyle), fontWeight: 700 };
  if (p.centered) h1.textAlign = "center";
  const h2: TextStyle = { ...(styles.heading2 as TextStyle), fontWeight: 700 };
  if (p.mark === "rule") Object.assign(h2, { borderBottomWidth: 1, borderColor: p.line, paddingBottom: 6 });
  if (p.mark === "bar") Object.assign(h2, { borderLeftWidth: 4, borderColor: p.accent, paddingLeft: 10 });
  if (p.mark === "pill") {
    Object.assign(h2, { backgroundColor: tint(p.accent, "24"), borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 });
  }
  const alert = (kind: keyof typeof ALERTS): TextStyle => {
    const color = alertColor(p, kind);
    return { color: p.ink, borderColor: tint(color, "66"), backgroundColor: tint(color, "16") };
  };
  const cell: TextStyle = { borderColor: p.line, color: p.ink };
  const code: TextStyle = { color: p.accent, backgroundColor: tint(p.accent, "1c") };
  return {
    ...styles,
    root: { ...(styles.root as TextStyle), fontFamily: paperFont(look, p), color: p.ink, selectionColor: tint(p.accent, "40") },
    heading: { color: p.heading },
    heading1: h1,
    heading2: h2,
    heading6: { ...(styles.heading6 as TextStyle), color: p.muted },
    strong: { color: p.heading },
    link: { color: p.accent, textDecorationColor: tint(p.accent, "66") },
    code: { ...(styles.code as TextStyle), ...code },
    keyboard: code,
    codeBlock: { backgroundColor: p.fill, borderColor: p.line },
    codeBlockCode: { ...(styles.codeBlockCode as TextStyle), color: p.ink, fontFamily: "monospace" },
    blockquote: {
      color: p.muted,
      borderStartWidth: 3,
      borderColor: tint(p.accent, "99"),
      backgroundColor: tint(p.accent, "10"),
      paddingVertical: 8,
      paddingRight: 12,
    },
    alert: alert("note"),
    alertNote: alert("note"),
    alertTip: alert("tip"),
    alertImportant: alert("important"),
    alertWarning: alert("warning"),
    alertCaution: alert("caution"),
    listMarker: { color: p.accent },
    listItem: { color: p.ink },
    listItemContent: { textDecorationColor: p.muted },
    taskMarker: { borderColor: p.muted },
    taskMarkerChecked: { backgroundColor: tint(p.accent, p.dark ? "66" : "ff"), borderColor: p.accent },
    rule: { borderColor: p.line },
    tableGrid: { borderColor: p.line },
    tableCell: cell,
    tableHead: { backgroundColor: p.fill },
    tableRow: { borderColor: p.line },
    tableHeaderCell: { ...cell, color: p.heading, fontWeight: 600 },
    summaryMarker: { color: p.muted },
    footnotes: { color: p.muted },
    footnoteLabel: { color: p.muted },
    footnoteReference: { color: p.accent },
  };
}

// Code coloring

const KEYWORDS = new Set(
  ("as async await break case catch class const continue def default defer do elif else enum except export extends false " +
    "final finally fn for from func function go if impl import in interface is lambda let loop match mod mut new nil none " +
    "None null package pass private pub public raise return self static struct super switch this throw trait true True " +
    "False try type use var void where while with yield").split(" "),
);
const HASH_COMMENTS = /^(py|python|sh|bash|zsh|shell|rb|ruby|yaml|yml|toml|r|perl|dockerfile|makefile|conf|ini)$/i;
const PLAIN = /^(text|txt|plain|plaintext|output|log|console)?$/i;

export type Piece = [text: string, color?: string];

export function highlight(code: string, language: string | undefined, style: Paper): Piece[] {
  const lang = (language ?? "").trim();
  if (PLAIN.test(lang) || code.length > 20000) return [[code]];
  const [comment, keyword, string, number, call] = style.dark
    ? ["#8b949e", "#c4a7ff", "#9fd68a", "#f5b27a", "#82b8ff"]
    : ["#6e7781", "#8250df", "#116329", "#953800", "#0550ae"];
  const lead = HASH_COMMENTS.test(lang) ? "#.*" : /^(sql|lua|haskell)$/i.test(lang) ? "--.*" : "\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/";
  const token = new RegExp(`(${lead})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(\\b\\d[\\w.]*)|([A-Za-z_$][\\w$]*)`, "g");
  const out: Piece[] = [];
  let plain = "";
  let at = 0;
  for (let m = token.exec(code); m; m = token.exec(code)) {
    plain += code.slice(at, m.index);
    at = m.index + m[0].length;
    const color = m[1] ? comment : m[2] ? string : m[3] ? number : KEYWORDS.has(m[0]) ? keyword : code[at] === "(" ? call : undefined;
    if (!color) {
      plain += m[0];
      continue;
    }
    if (plain) out.push([plain]);
    plain = "";
    out.push([m[0], color]);
  }
  plain += code.slice(at);
  if (plain) out.push([plain]);
  return out;
}

/** The built-in highlighter follows the app's scheme, so a page of the other scheme is colored here. */
export function recolor(document: TextViewDocument, style: Paper, scheme: "light" | "dark"): TextViewDocument {
  if (style.id === "default" || style.dark === (scheme === "dark")) return document;
  const walk = (blocks: TextViewBlock[]): TextViewBlock[] =>
    blocks.map((block): TextViewBlock => {
      switch (block.type) {
        case "codeBlock": {
          if (block.content || !block.language) return block;
          const content = highlight(block.code, block.language, style).map(([text, color]): TextViewInline =>
            color ? { type: "textStyle", color, content: [{ type: "text", text }] } : { type: "text", text },
          );
          return { ...block, content };
        }
        case "blockquote":
        case "details":
          return { ...block, children: walk(block.children) };
        case "list":
          return { ...block, items: block.items.map((item) => ({ ...item, children: walk(item.children) })) };
        default:
          return block;
      }
    });
  return { ...document, blocks: walk(document.blocks) };
}
