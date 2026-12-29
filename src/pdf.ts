// Lays a parsed note out on A4 pages and writes them as a PDF: each page an
// image drawn in the system's fonts, under an invisible layer of its text.
import { t } from "./i18n";
import { Buffer } from "buffer";
import { type CanvasRenderingContext2D, OffscreenCanvas } from "nsh";
import type { TextViewBlock, TextViewDocument, TextViewImage, TextViewInline, TextViewTable } from "nsh/base";
import { deflateSync, inflateSync } from "zlib";
import type { Look } from "./appearance";
import { alertColor, highlight, type Paper, paperFont, scaled } from "./paper";

/** Layout units: CSS pixels of an A4 page. */
export const PAGE_W = 794;
export const PAGE_H = 1123;
const SIDE = 72;
const TOP = 64;
const BOTTOM = PAGE_H - 72;
const SCALE = 2;

type Measure = (text: string, font: string) => number;
export type Images = Map<string, { width: number; height: number }>;

type Op =
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; r?: number }
  | { kind: "text"; x: number; y: number; w: number; text: string; font: string; size: number; color: string; href?: string }
  | { kind: "image"; src: string; x: number; y: number; w: number; h: number };

export interface Laid {
  pages: Op[][];
  marks: { title: string; level: number; page: number; y: number }[];
}

interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  under?: boolean;
  href?: string;
  small?: boolean;
  color?: string;
  mark?: boolean;
}

interface Face {
  size: number;
  line: number;
  color: string;
  bold?: boolean;
  align?: string;
  mono?: boolean;
  struck?: boolean;
}

interface Bit {
  run: Run;
  text: string;
  font: string;
  size: number;
  x: number;
  w: number;
}

interface Frame {
  x: number;
  w: number;
  fill?: string;
  bar: string;
  top: number;
}

const CJK = "\\u2e80-\\ua4cf\\uac00-\\ud7af\\uf900-\\ufaff\\uff00-\\uffef";
const TOKENS = new RegExp(`[${CJK}]| +|[^ ${CJK}]+`, "g");
const NO_START = /^[，。、；：！？）》」』】〉…,.;:!?)\]]/;
const sized = (size: number, ratio: number, color: string, more: Partial<Face> = {}): Face => ({
  size,
  line: Math.round(size * ratio),
  color,
  ...more,
});

function flatten(content: TextViewInline[], style: Omit<Run, "text"> = {}, out: Run[] = []): Run[] {
  const inner = (nodes: TextViewInline[], more: Omit<Run, "text">) => flatten(nodes, { ...style, ...more }, out);
  const add = (text: string, more: Omit<Run, "text"> = {}) => {
    if (text) out.push({ ...style, ...more, text: text.replace(/[\r\n\t]+/g, " ") });
  };
  for (const node of content) {
    switch (node.type) {
      case "text": add(node.text); break;
      case "strong": inner(node.content, { bold: true }); break;
      case "emphasis": inner(node.content, { italic: true }); break;
      case "strikethrough": inner(node.content, { strike: true }); break;
      case "underline": inner(node.content, { under: true }); break;
      case "highlight": inner(node.content, { mark: true }); break;
      case "textStyle": inner(node.content, { color: node.color ?? style.color }); break;
      case "superscript":
      case "subscript":
      case "small": inner(node.content, { small: true }); break;
      case "code": add(node.code, { code: true }); break;
      case "keyboard": add(node.text, { code: true }); break;
      case "math": add(node.tex, { code: true }); break;
      case "link": inner(node.content, { href: node.url }); break;
      case "image": add(node.alt ? t("[图片：{0}]", node.alt) : t("[图片]"), { italic: true }); break;
      case "break": out.push({ ...style, text: "\n" }); break;
      case "footnoteReference": add(`[${node.index}]`, { small: true }); break;
      case "custom":
        if (node.content?.length) inner(node.content, {});
        else add(node.text ?? "");
        break;
    }
  }
  return out;
}

const isImage = (node: TextViewInline): node is Extract<TextViewInline, { type: "image" }> => node.type === "image";

class Layout {
  private pages: { back: Op[]; front: Op[] }[] = [{ back: [], front: [] }];
  private marks: Laid["marks"] = [];
  private y = TOP;
  private frames: Frame[] = [];
  private widths = new Map<string, number>();
  /** Drawn once the next line or block of a list item is placed. */
  private lead?: (top: number) => void;
  /** No gap before the first block of a container. */
  private fresh = true;
  private family: string;
  private body: Face;
  private plain: boolean;
  private line: string;

  constructor(private p: Paper, private look: Look, private measure: Measure, private images: Images) {
    this.family = paperFont(look, p);
    this.body = sized(scaled(look, 15), look.line_spacing + 0.1, p.ink);
    this.plain = p.id === "default";
    this.line = this.plain ? "#d0d4da" : p.line;
  }

  private get ops() {
    return this.pages[this.pages.length - 1].front;
  }

  private width(text: string, font: string) {
    const key = `${font}\0${text}`;
    let w = this.widths.get(key);
    if (w === undefined) this.widths.set(key, (w = this.measure(text, font)));
    return w;
  }

  private font(run: Run, face: Face, size: number) {
    const family = run.code || face.mono ? "monospace" : this.family;
    return `${run.italic ? "italic " : ""}${run.bold || face.bold ? "700" : "400"} ${size}px ${family}`;
  }

  private paintFrame(frame: Frame) {
    const back = this.pages[this.pages.length - 1].back;
    const h = this.y - frame.top;
    if (h <= 0) return;
    if (frame.fill) back.push({ kind: "rect", x: frame.x, y: frame.top, w: frame.w, h, fill: frame.fill });
    back.push({ kind: "rect", x: frame.x, y: frame.top, w: 3, h, fill: frame.bar });
  }

  /** Starts a new page unless `h` still fits. */
  private room(h: number) {
    if (this.y + h <= BOTTOM || this.y <= TOP) return;
    for (const frame of this.frames) this.paintFrame(frame);
    this.pages.push({ back: [], front: [] });
    this.y = TOP;
    for (const frame of this.frames) frame.top = TOP;
  }

  private gap(h: number) {
    if (!this.fresh && this.y > TOP) this.y += h;
    this.fresh = false;
  }

  /** Makes room for `h` and returns its top. */
  private place(h: number, keep = h) {
    this.room(Math.max(h, Math.min(keep, BOTTOM - TOP)));
    const lead = this.lead;
    this.lead = undefined;
    lead?.(this.y);
    return this.y;
  }

  private within(work: () => void) {
    this.fresh = true;
    work();
    this.fresh = false;
    this.lead = undefined;
  }

  private wrap(runs: Run[], face: Face, max: number): Bit[][] {
    const lines: Bit[][] = [[]];
    let x = 0;
    for (const run of runs) {
      if (run.text === "\n") {
        lines.push([]);
        x = 0;
        continue;
      }
      const size = face.size * (run.small ? 0.8 : run.code ? 0.88 : 1);
      const font = this.font(run, face, Math.round(size * 10) / 10);
      const pad = run.code ? 3 : 0;
      const tokens = face.mono ? Array.from(run.text.match(/[\s\S]/gu) ?? []) : (run.text.match(TOKENS) ?? []);
      for (const token of tokens) {
        let w = this.width(token, font);
        const blank = !face.mono && token.startsWith(" ");
        if (blank && x === 0) continue;
        if (!blank && x > 0 && x + w + pad > max && (face.mono || !NO_START.test(token))) {
          lines.push([]);
          x = 0;
        }
        for (const piece of w > max ? Array.from(token) : [token]) {
          if (piece !== token) {
            w = this.width(piece, font);
            if (x > 0 && x + w > max) {
              lines.push([]);
              x = 0;
            }
          }
          const line = lines[lines.length - 1];
          const last = line[line.length - 1];
          if (last && last.run === run) {
            last.text += piece;
            last.w += w;
          } else {
            x += pad;
            line.push({ run, text: piece, font, size, x, w });
          }
          x += w;
        }
      }
      if (pad) x += pad;
    }
    // Summed pieces drift a little from whole runs, so runs are measured whole.
    for (const row of lines) {
      if (!face.mono) {
        while (row.length) {
          const last = row[row.length - 1];
          last.text = last.text.replace(/ +$/, "");
          if (last.text) break;
          row.pop();
        }
      }
      let at = 0;
      for (const bit of row) {
        const pad = bit.run.code ? 3 : 0;
        bit.w = this.width(bit.text, bit.font);
        bit.x = at + pad;
        at = bit.x + bit.w + pad;
      }
    }
    return lines;
  }

  private drawLine(bits: Bit[], face: Face, left: number, top: number, max: number) {
    const p = this.p;
    const tail = bits[bits.length - 1];
    const end = tail ? tail.x + tail.w : 0;
    const offset = face.align === "center" ? (max - end) / 2 : face.align === "right" ? max - end : 0;
    const base = top + face.line / 2 + face.size * 0.35;
    for (const bit of bits) {
      const { run, size, w } = bit;
      const x = left + Math.max(0, offset) + bit.x;
      if (run.code) this.ops.push({ kind: "rect", x: x - 3, y: base - size, w: w + 6, h: size * 1.35, fill: this.plain ? "#eceef1" : `${p.accent}1c`, r: 3 });
      if (run.mark) this.ops.push({ kind: "rect", x, y: base - size, w, h: size * 1.3, fill: "#facc1566" });
      const color =
        run.color ??
        (run.href || (run.code && !this.plain) ? p.accent : run.bold && !face.bold && !this.plain ? p.heading : face.color);
      this.ops.push({ kind: "text", x, y: base, w, text: bit.text, font: bit.font, size, color, href: run.href });
      if (run.under || run.href) this.ops.push({ kind: "rect", x, y: base + 2.5, w, h: 0.8, fill: run.href ? `${p.accent}80` : color });
      if (run.strike || face.struck) this.ops.push({ kind: "rect", x, y: base - size * 0.3, w, h: 0.8, fill: color });
    }
  }

  private flow(runs: Run[], face: Face, x: number, w: number) {
    const lines = this.wrap(runs, face, w);
    lines.forEach((bits, i) => {
      // No single line of a paragraph alone at either edge of a page.
      const pair = (i === 0 && lines.length > 1) || (i > 1 && i === lines.length - 2);
      this.drawLine(bits, face, x, this.place(face.line, face.line * (pair ? 2 : 1)), w);
      this.y += face.line;
    });
  }

  document(doc: TextViewDocument): Laid {
    const w = PAGE_W - SIDE * 2;
    this.blocks(doc.blocks, SIDE, w, this.body, 0, 12);
    if (doc.footnotes?.length) {
      this.gap(12);
      this.rule(SIDE, w);
      const items = doc.footnotes.map((note) => ({ children: note.children }));
      this.blocks([{ type: "list", ordered: true, items }], SIDE, w, sized(scaled(this.look, 13), 1.6, this.p.muted), 0, 12);
    }
    return { pages: this.pages.map((page) => [...page.back, ...page.front]), marks: this.marks };
  }

  private rule(x: number, w: number) {
    this.y = this.place(20) + 20;
    this.ops.push({ kind: "rect", x, y: this.y - 10, w, h: 1, fill: this.line });
  }

  private blocks(blocks: TextViewBlock[], x: number, w: number, face: Face, depth: number, gap: number) {
    blocks.forEach((block, i) => this.block(block, blocks[i - 1], x, w, face, depth, gap));
  }

  private block(block: TextViewBlock, before: TextViewBlock | undefined, x: number, w: number, face: Face, depth: number, gap: number) {
    const p = this.p;
    switch (block.type) {
      case "heading": {
        this.gap(before?.type === "heading" ? 12 : block.level <= 2 ? 28 : 20);
        const size = scaled(this.look, [0, 27, 20, 17, 15, 15, 15][block.level]);
        const head = sized(size, block.level === 1 ? 1.3 : 1.4, block.level === 6 ? p.muted : p.heading, {
          bold: true,
          align: block.align ?? (block.level === 1 && p.centered ? "center" : undefined),
        });
        const mark = block.level === 2 ? p.mark : "plain";
        const left = mark === "bar" ? 14 : mark === "pill" ? 12 : 0;
        const inner = w - left - (mark === "pill" ? 12 : 0);
        const padY = mark === "pill" ? 4 : 0;
        const runs = flatten(block.content);
        const lines = this.wrap(runs, head, inner);
        const h = lines.length * head.line + padY * 2 + (mark === "rule" ? 7 : 0);
        // A heading stays on the page of what follows it.
        const top = this.place(h, h + 12 + this.body.line * 2);
        if (mark === "bar") this.ops.push({ kind: "rect", x, y: top, w: 4, h, fill: p.accent });
        if (mark === "pill") this.ops.push({ kind: "rect", x, y: top, w, h, fill: `${p.accent}24`, r: 8 });
        if (mark === "rule") this.ops.push({ kind: "rect", x, y: top + h - 1, w, h: 1, fill: p.line });
        this.marks.push({ title: runs.map((r) => r.text).join("").trim(), level: block.level, page: this.pages.length - 1, y: top });
        lines.forEach((bits, i) => this.drawLine(bits, head, x + left, top + padY + i * head.line, inner));
        this.y = top + h;
        return;
      }
      case "paragraph": {
        this.gap(gap);
        const images = block.content.filter(isImage);
        const alone = block.content.every((n) => isImage(n) || n.type === "break" || (n.type === "text" && !n.text.trim()));
        if (alone && images.length && images.every((image) => this.images.has(image.src))) {
          images.forEach((image, i) => {
            if (i) this.y += gap;
            this.image(image, x, w, block.align);
          });
        } else this.flow(flatten(block.content), { ...face, align: block.align }, x, w);
        return;
      }
      case "blockquote": {
        this.gap(gap);
        this.place(face.line + 20, face.line * 2 + 20);
        const tint = block.alert ? alertColor(p, block.alert) : p.accent;
        const bare = this.plain && !block.alert;
        const frame: Frame = bare
          ? { x, w, bar: "#c9ccd1", top: this.y }
          : { x, w, fill: tint + (block.alert ? "16" : "10"), bar: block.alert ? tint : `${tint}99`, top: this.y };
        this.frames.push(frame);
        const pad = bare ? 0 : 10;
        this.y += pad;
        this.within(() => this.blocks(block.children, x + 17, w - 17 - (bare ? 0 : 12), block.alert ? face : { ...face, color: p.muted }, depth, 10));
        this.y += pad;
        this.frames.pop();
        this.paintFrame(frame);
        return;
      }
      case "list": {
        this.gap(gap);
        if (this.lead) this.place(face.line);
        const indent = Math.round(face.size * (block.ordered ? 1.9 : 1.6));
        const between = block.loose ? 10 : 4;
        block.items.forEach((item, i) => {
          if (i > 0) this.gap(between);
          this.within(() => {
            this.lead = (top) => this.marker(block.ordered ? `${(block.start ?? 1) + i}.` : ["•", "◦", "▪"][depth % 3], item.checked, x, top, indent, face);
            if (!item.children.length) {
              this.place(face.line);
              this.y += face.line;
            }
            const own = item.checked ? { ...face, color: p.muted, struck: true } : { ...face, struck: false };
            this.blocks(item.children, x + indent, w - indent, own, depth + 1, between);
          });
        });
        return;
      }
      case "codeBlock":
        this.gap(gap);
        this.code(block.code, block.language, x, w);
        return;
      case "math":
        this.gap(gap);
        this.code(block.tex, "", x, w);
        return;
      case "table":
        this.gap(gap);
        this.table(block, x, w);
        return;
      case "rule":
        this.gap(gap);
        this.rule(x, w);
        return;
      case "details":
        this.gap(gap);
        this.flow(flatten(block.summary), { ...face, bold: true }, x, w);
        this.blocks(block.children, x + 14, w - 14, face, depth, 6);
        return;
      case "custom":
        if (block.children?.length) this.blocks(block.children, x, w, face, depth, gap);
        else if (block.text) {
          this.gap(gap);
          this.flow(flatten([{ type: "text", text: block.text }]), face, x, w);
        }
        return;
    }
  }

  private marker(text: string, checked: boolean | null | undefined, x: number, top: number, indent: number, face: Face) {
    const p = this.p;
    if (checked != null) {
      const s = Math.round(face.size);
      const y = top + (face.line - s) / 2;
      this.ops.push({ kind: "rect", x, y, w: s, h: s, r: 3, stroke: checked ? p.accent : p.muted, fill: checked ? p.accent : undefined });
      if (checked) {
        const size = s - 3;
        const font = `700 ${size}px sans-serif`;
        const w = this.width("✓", font);
        this.ops.push({ kind: "text", x: x + (s - w) / 2, y: y + s / 2 + size * 0.35, w, text: "✓", font, size, color: p.bg });
      }
      return;
    }
    const font = /\d/.test(text) ? this.font({ text }, face, face.size) : `400 ${face.size}px sans-serif`;
    const w = this.width(text, font);
    this.ops.push({ kind: "text", x: x + indent - w - 7, y: top + face.line / 2 + face.size * 0.35, w, text, font, size: face.size, color: this.plain ? p.muted : p.accent });
  }

  private image(image: TextViewImage, x: number, w: number, align?: string) {
    const natural = this.images.get(image.src)!;
    const length = (value: number | string | undefined, of: number) =>
      typeof value === "number" ? value : value ? (of * parseFloat(value)) / 100 : 0;
    let iw = length(image.width, w);
    let ih = typeof image.height === "number" ? image.height : 0;
    if (!iw) iw = ih ? (ih * natural.width) / natural.height : natural.width;
    if (!ih) ih = (iw * natural.height) / natural.width;
    const fit = Math.min(1, w / iw, (BOTTOM - TOP) / ih);
    iw *= fit;
    ih *= fit;
    const top = this.place(ih);
    this.ops.push({ kind: "image", src: image.src, x: x + (align === "center" ? (w - iw) / 2 : align === "right" ? w - iw : 0), y: top, w: iw, h: ih });
    this.y = top + ih;
  }

  private code(code: string, language: string | undefined, x: number, w: number) {
    const face = sized(scaled(this.look, 13), 1.6, this.p.ink, { mono: true });
    const rows: Run[][] = [[]];
    for (const [text, color] of highlight(code.replace(/\t/g, "    ").replace(/\n+$/, ""), language, this.p)) {
      text.split("\n").forEach((part, i) => {
        if (i) rows.push([]);
        if (part) rows[rows.length - 1].push({ text: part, color });
      });
    }
    const lines = rows.flatMap((row) => this.wrap(row, face, w - 28));
    let i = 0;
    // One box for the lines that share a page.
    while (i < lines.length) {
      const pad = 12;
      const top = this.place(face.line + pad * 2, Math.min(lines.length - i, 4) * face.line + pad * 2);
      const count = Math.max(1, Math.min(lines.length - i, Math.floor((BOTTOM - top - pad * 2) / face.line)));
      const h = count * face.line + pad * 2;
      this.ops.push({ kind: "rect", x, y: top, w, h, fill: this.p.fill, stroke: this.line, r: 8 });
      for (let k = 0; k < count; k++) this.drawLine(lines[i + k], face, x + 14, top + pad + k * face.line, w - 28);
      this.y = top + h;
      i += count;
    }
  }

  private table(table: TextViewTable, x: number, w: number) {
    const rows = [...(table.head.length ? [table.head] : []), ...(table.rows ?? [])];
    const columns = Math.max(0, ...rows.map((row) => row.length));
    if (!columns) return;
    const face = sized(scaled(this.look, 14), 1.55, this.p.ink);
    const head: Face = { ...face, bold: true, color: this.p.heading };
    const runs = rows.map((row) => row.map((cell) => flatten(cell.content)));
    const natural = Array.from({ length: columns }, (_, c) =>
      Math.max(30, ...runs.map((row) => this.wrap(row[c] ?? [], head, 1e6).reduce((most, line) => {
        const tail = line[line.length - 1];
        return Math.max(most, tail ? tail.x + tail.w : 0);
      }, 0))) + 21,
    );
    const total = natural.reduce((a, b) => a + b, 0);
    let widths = natural.map((n) => (n * w) / total);
    if (total > w) {
      // Narrow columns keep their width; the wide ones share what is left.
      let rest = w;
      let open = columns;
      widths = natural.slice();
      const floor = Math.min(rest / columns, 90);
      for (const c of natural.map((_, c) => c).sort((a, b) => natural[a] - natural[b])) {
        if (natural[c] <= rest / open) {
          rest -= natural[c];
          open--;
        } else widths[c] = -1;
      }
      const wide = natural.reduce((a, n, c) => a + (widths[c] < 0 ? n : 0), 0);
      if (open) widths = widths.map((v, c) => (v < 0 ? floor + ((rest - floor * open) * natural[c]) / wide : v));
    }
    runs.forEach((row, r) => {
      const isHead = r === 0 && table.head.length > 0;
      const own = isHead ? head : face;
      const cells = widths.map((cw, c) => this.wrap(row[c] ?? [], own, cw - 20));
      const count = Math.max(...cells.map((cell) => cell.length));
      let from = 0;
      while (from < count) {
        const want = (count - from) * face.line + 14;
        const top = this.place(Math.min(want, face.line + 14), isHead ? want + face.line + 14 : Math.min(want, 300));
        const fit = Math.max(1, Math.min(count - from, Math.floor((BOTTOM - top - 14) / face.line)));
        const h = fit * face.line + 14;
        let left = x;
        cells.forEach((cell, c) => {
          const align = table.align?.[c];
          this.ops.push({ kind: "rect", x: left, y: top, w: widths[c], h, stroke: this.line, fill: isHead ? this.p.fill : undefined });
          cell.slice(from, from + fit).forEach((bits, k) => this.drawLine(bits, { ...own, align }, left + 10, top + 7 + k * face.line, widths[c] - 20));
          left += widths[c];
        });
        this.y = top + h;
        from += fit;
        if (from < count) this.room(BOTTOM);
      }
    });
  }
}

export function layOut(doc: TextViewDocument, look: Look, style: Paper, measure: Measure, images: Images = new Map()) {
  return new Layout(style, look, measure, images).document(doc);
}

/** The sources of the images standing alone in paragraphs. */
export function imageSources(blocks: TextViewBlock[], out = new Set<string>()): Set<string> {
  for (const block of blocks) {
    if (block.type === "paragraph") for (const node of block.content) if (isImage(node)) out.add(node.src);
    if (block.type === "blockquote" || block.type === "details") imageSources(block.children, out);
    if (block.type === "list") for (const item of block.items) imageSources(item.children, out);
  }
  return out;
}

// Drawing

function paint(ctx: CanvasRenderingContext2D, ops: Op[], style: Paper, label: string) {
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  for (const op of ops) {
    if (op.kind === "text") {
      ctx.font = op.font;
      ctx.fillStyle = op.color;
      ctx.fillText(op.text, op.x, op.y);
    } else if (op.kind === "image") {
      ctx.drawImage(op.src, op.x, op.y, op.w, op.h);
    } else {
      const shape = () => {
        ctx.beginPath();
        if (op.r) ctx.roundRect(op.x, op.y, op.w, op.h, op.r);
        else ctx.rect(op.x, op.y, op.w, op.h);
      };
      if (op.fill) {
        shape();
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        shape();
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
  ctx.font = "400 11px sans-serif";
  ctx.fillStyle = style.muted;
  ctx.textAlign = "center";
  ctx.fillText(label, PAGE_W / 2, PAGE_H - 34);
}

export interface PageImage {
  width: number;
  height: number;
  channels: 1 | 3;
  data: Uint8Array;
}

/** A PNG's compressed pixels as a PDF takes them. */
export function pngImage(png: Uint8Array): PageImage {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const [depth, type, interlace] = [png[24], png[25], png[28]];
  if (depth !== 8 || interlace || ![0, 2, 4, 6].includes(type)) throw new Error(t("不支持的页面图像格式"));
  const chunks: Uint8Array[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const length = view.getUint32(at);
    if (view.getUint32(at + 4) === 0x49444154) chunks.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const data = Buffer.concat(chunks);
  if (type === 0 || type === 2) return { width, height, channels: type === 0 ? 1 : 3, data };
  // PDF images keep no alpha beside the colors, and pages are opaque. Every
  // PNG filter predicts each channel on its own, so dropping the alpha bytes
  // from the filtered rows leaves the colors intact.
  const raw = inflateSync(data);
  const size = type === 6 ? 4 : 2;
  const stride = width * size;
  const channels = type === 6 ? 3 : 1;
  if (raw.length < height * (stride + 1)) throw new Error(t("页面图像不完整"));
  const line = width * channels;
  const groups = Math.ceil(width / 4) * 4;
  const source = new Int32Array(groups);
  const input = new Uint8Array(source.buffer);
  const packed = new Int32Array(groups);
  const output = new Uint8Array(packed.buffer, 0, line);
  const out = new Uint8Array(height * (line + 1));
  const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  for (let y = 0; y < height; y++) {
    const from = y * (stride + 1);
    out[y * (line + 1)] = raw[from];
    input.set(raw.subarray(from + 1, from + 1 + stride));
    if (type === 6 && little) {
      for (let i = 0, o = 0; i < groups; i += 4, o += 3) {
        const a = source[i], b = source[i + 1], c = source[i + 2], d = source[i + 3];
        packed[o] = (a & 0xffffff) | (b << 24);
        packed[o + 1] = ((b >>> 8) & 0xffff) | (c << 16);
        packed[o + 2] = ((c >>> 16) & 0xff) | (d << 8);
      }
    } else {
      for (let i = 0, o = 0; i < stride; i += size) {
        for (let k = 0; k < channels; k++) output[o++] = input[i + k];
      }
    }
    out.set(output, y * (line + 1) + 1);
  }
  return { width, height, channels, data: deflateSync(out) };
}

/** `limit`: the largest file accepted; pages are drawn coarser when that helps it fit. */
export async function renderPdf(doc: TextViewDocument, title: string, look: Look, style: Paper, images: Images, progress?: (page: number, all: number) => void, limit = Infinity) {
  const ruler = new OffscreenCanvas(1, 1).getContext("2d");
  let current = "";
  const laid = layOut(doc, look, style, (text, font) => {
    if (font !== current) ruler.font = current = font;
    return ruler.measureText(text).width;
  }, images);
  const total = (pictures: PageImage[]) => pictures.reduce((sum, p) => sum + p.data.length, 0);
  let pictures: PageImage[] = [];
  // Leave some room for the text layer and the structure.
  const budget = limit - 64 * 1024 - laid.pages.length * 8 * 1024;
  for (const scale of [SCALE, 1.25]) {
    pictures = [];
    for (const [i, ops] of laid.pages.entries()) {
      progress?.(i + 1, laid.pages.length);
      const canvas = new OffscreenCanvas(PAGE_W, PAGE_H);
      paint(canvas.getContext("2d"), ops, style, `${i + 1} / ${laid.pages.length}`);
      const blob = await canvas.convertToBlob({ type: "image/png", scale });
      pictures.push(pngImage(new Uint8Array(await blob.arrayBuffer())));
      if (total(pictures) > budget) break;
    }
    if (pictures.length === laid.pages.length && total(pictures) <= budget) return writePdf(laid, pictures, title);
  }
  throw new Error(t("PDF 超过了 {0} MB 的写入上限，可以改为导出 HTML", Math.round(limit / 1048576)));
}

// Writing

const hex4 = (unit: number) => unit.toString(16).padStart(4, "0");
function utf16(text: string) {
  let out = "";
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i));
  return out;
}
const pdfText = (text: string) => `<feff${utf16(text)}>`;
/** A URI string; anything but plain ASCII is percent-encoded. */
const pdfUri = (url: string) =>
  `(${url.replace(/[^\x21-\x7e]|[()\\]/gu, (ch) =>
    Array.from(Buffer.from(ch, "utf8"), (b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join(""),
  )})`;

export function writePdf(laid: Laid, pictures: PageImage[], title: string): Uint8Array {
  const objects: (Uint8Array | string)[][] = [];
  const reserve = () => objects.push([]);
  const put = (id: number, ...parts: (Uint8Array | string)[]) => void (objects[id - 1] = parts);
  const add = (...parts: (Uint8Array | string)[]) => objects.push(parts);
  const stream = (dict: string, data: Uint8Array) => [`<< ${dict} /Length ${data.length} >>\nstream\n`, data, "\nendstream"] as const;
  const ref = (id: number) => `${id} 0 R`;
  const num = (v: number) => String(Math.round(v * 100) / 100);

  const W = 595.28, H = 841.89, k = W / PAGE_W;
  const catalog = reserve(), tree = reserve();
  const pages = laid.pages.map(() => reserve());

  // Invisible text: a font without glyphs whose codes are UTF-16 units.
  const used = new Set<number>();
  for (const ops of laid.pages) {
    for (const op of ops) if (op.kind === "text") for (let i = 0; i < op.text.length; i++) used.add(op.text.charCodeAt(i));
  }
  const cmap: string[] = [];
  const high = new Map<number, number[]>();
  for (const code of [...used].sort((a, b) => a - b)) {
    const codes = high.get(code >> 8) ?? [];
    codes.push(code);
    high.set(code >> 8, codes);
  }
  for (const codes of high.values()) {
    for (let i = 0; i < codes.length; i += 100) {
      const part = codes.slice(i, i + 100);
      cmap.push(`${part.length} beginbfchar`, ...part.map((c) => `<${hex4(c)}> <${hex4(c)}>`), "endbfchar");
    }
  }
  const toUnicode = add(...stream("/Filter /FlateDecode", deflateSync(Buffer.from(
    ["/CIDInit /ProcSet findresource begin", "12 dict begin", "begincmap", "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
      "/CMapName /Adobe-Identity-UCS def", "/CMapType 2 def", "1 begincodespacerange", "<0000> <ffff>", "endcodespacerange",
      ...cmap, "endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end"].join("\n")))));
  const descriptor = add("<< /Type /FontDescriptor /FontName /GlyphLessFont /Flags 5 /FontBBox [0 0 500 1000] /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 80 >>");
  const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /GlyphLessFont /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ref(descriptor)} /DW 500 >>`);
  const font = add(`<< /Type /Font /Subtype /Type0 /BaseFont /GlyphLessFont /Encoding /Identity-H /DescendantFonts [${ref(cid)}] /ToUnicode ${ref(toUnicode)} >>`);

  laid.pages.forEach((ops, i) => {
    const image = pictures[i];
    const picture = add(...stream(
      `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /Device${image.channels === 3 ? "RGB" : "Gray"} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${image.channels} /BitsPerComponent 8 /Columns ${image.width} >>`,
      image.data));
    const content = [`q ${W} 0 0 ${H} 0 0 cm /P Do Q`, "BT 3 Tr"];
    const links: string[] = [];
    for (const op of ops) {
      if (op.kind !== "text" || !op.text.length) continue;
      const size = op.size * k, x = op.x * k, y = H - op.y * k;
      const stretch = ((op.w * k) / (op.text.length * size * 0.5)) * 100;
      content.push(`/F ${num(size)} Tf ${num(stretch)} Tz 1 0 0 1 ${num(x)} ${num(y)} Tm <${utf16(op.text)}> Tj`);
      if (op.href && /^(https?|mailto):/i.test(op.href)) {
        links.push(ref(add(`<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${num(x)} ${num(y - size * 0.25)} ${num(x + op.w * k)} ${num(y + size)}] /A << /S /URI /URI ${pdfUri(op.href)} >> >>`)));
      }
    }
    content.push("ET");
    const body = add(...stream("/Filter /FlateDecode", deflateSync(Buffer.from(content.join("\n")))));
    put(pages[i], `<< /Type /Page /Parent ${ref(tree)} /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${ref(picture)} >> /Font << /F ${ref(font)} >> >> /Contents ${ref(body)}${links.length ? ` /Annots [${links.join(" ")}]` : ""} >>`);
  });

  // Bookmarks, nested by heading level.
  let outline = "";
  if (laid.marks.length) {
    interface Node { id: number; level: number; up?: Node; kids: Node[]; body: string }
    const root: Node = { id: reserve(), level: 0, kids: [], body: "" };
    const all: Node[] = [];
    let parent = root;
    for (const mark of laid.marks) {
      while (parent.up && parent.level >= mark.level) parent = parent.up;
      const node: Node = { id: reserve(), level: mark.level, up: parent, kids: [], body: `/Title ${pdfText(mark.title)} /Dest [${ref(pages[mark.page])} /XYZ 0 ${num(H - (mark.y - 16) * k)} null]` };
      parent.kids.push(node);
      all.push(node);
      parent = node;
    }
    const count = (node: Node): number => node.kids.reduce((sum, kid) => sum + 1 + count(kid), 0);
    const span = (node: Node) => (node.kids.length ? ` /First ${ref(node.kids[0].id)} /Last ${ref(node.kids[node.kids.length - 1].id)} /Count ${count(node)}` : "");
    for (const node of all) {
      const siblings = node.up!.kids, at = siblings.indexOf(node);
      put(node.id, `<< ${node.body} /Parent ${ref(node.up!.id)}${at > 0 ? ` /Prev ${ref(siblings[at - 1].id)}` : ""}${at < siblings.length - 1 ? ` /Next ${ref(siblings[at + 1].id)}` : ""}${span(node)} >>`);
    }
    put(root.id, `<< /Type /Outlines${span(root)} >>`);
    outline = ` /Outlines ${ref(root.id)}`;
  }
  put(tree, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(ref).join(" ")}] >>`);
  put(catalog, `<< /Type /Catalog /Pages ${ref(tree)}${outline} >>`);
  const info = add(`<< /Title ${pdfText(title)} /Producer (Timemark) >>`);

  const parts: Uint8Array[] = [];
  let length = 0;
  const write = (part: Uint8Array | string) => {
    const bytes = typeof part === "string" ? Buffer.from(part, "latin1") : part;
    parts.push(bytes);
    length += bytes.length;
  };
  write("%PDF-1.5\n%\xe2\xe3\xcf\xd3\n");
  const offsets = objects.map((object, i) => {
    const at = length;
    write(`${i + 1} 0 obj\n`);
    object.forEach(write);
    write("\nendobj\n");
    return at;
  });
  const xref = length;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  write(`trailer\n<< /Size ${objects.length + 1} /Root ${ref(catalog)} /Info ${ref(info)} >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}
