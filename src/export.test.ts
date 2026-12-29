import { Buffer } from "buffer";
import { TextView } from "nsh/base";
import { expect, test } from "nsh/test";
import { deflateSync, inflateSync } from "zlib";
import { DEFAULT_LOOK, previewStyles } from "./appearance";
import { toHtml } from "./html";
import { chosenPaper, highlight, PAPERS, paperFor, recolor, styledPreview } from "./paper";
import { layOut, PAGE_H, PAGE_W, pngImage, writePdf } from "./pdf";

const measure = (text: string, font: string) => Array.from(text).length * Number(/([\d.]+)px/.exec(font)![1]) * 0.6;
const SAMPLE = "# 标题\n\n正文 *斜体* `code` ~~del~~ [链接](https://example.com/a\\)b)\n\n## 小节\n\n> 引用\n\n> [!NOTE]\n> 提示\n\n1. 一\n   - 嵌套\n2. 二\n\n- [x] 完成\n\n---\n\n| a | b |\n|:-|-:|\n| 1 | 2 |\n\n```js\nconst a = 1; // c\n```\n\n脚注[^1]\n\n[^1]: 说明\n";

test("preview styles", () => {
  expect(styledPreview(DEFAULT_LOOK)).toEqual(previewStyles(DEFAULT_LOOK));
  expect(chosenPaper({ ...DEFAULT_LOOK, preview_style: "gone" })).toBe(undefined);
  expect(paperFor(DEFAULT_LOOK, "light").bg).toBe("#ffffff");
  for (const paper of PAPERS) expect(Boolean(styledPreview({ ...DEFAULT_LOOK, preview_style: paper.id }).heading)).toBe(true);

  const code = 'if (x) return f("a\\"b", 42); /* c */';
  expect(highlight(code, "js", PAPERS[0]).map(([t]) => t).join("")).toBe(code);
  const doc = TextView.parse("```js\nconst a = 1;\n```");
  expect(recolor(doc, PAPERS[0], "light")).toBe(doc);
  expect(JSON.stringify(recolor(doc, PAPERS[0], "dark"))).toContain("#8250df");
});

test("long notes paginate inside the page", () => {
  const long = SAMPLE + "\n" + ("这是一段较长的正文，with English words. ".repeat(40) + "\n\n").repeat(6) +
    "x".repeat(400) + "\n\n```\n" + "line\n".repeat(120) + "```\n\n| a | b |\n|-|-|\n" + `| ${"cell ".repeat(30)} | y |\n`.repeat(30) +
    `\n| c |\n|-|\n| ${"字".repeat(4000)} |\n\n> ${"引用内容 ".repeat(800)}\n`;
  for (const paper of [PAPERS[0], PAPERS[2], paperFor(DEFAULT_LOOK, "light")]) {
    const laid = layOut(TextView.parse(long), DEFAULT_LOOK, paper, measure);
    expect(laid.pages.length).toBeGreaterThan(5);
    expect(laid.marks.map((m) => m.title)).toEqual(["标题", "小节"]);
    for (const page of laid.pages) {
      expect(page.length).toBeGreaterThan(0);
      for (const op of page) {
        const right = op.x + op.w, bottom = op.kind === "text" ? op.y : op.y + op.h;
        expect(op.x >= 0 && right <= PAGE_W - 60 && op.y >= 60 && bottom <= PAGE_H - 60).toBe(true);
      }
    }
  }
});

test("writes a PDF with valid offsets", () => {
  const chunk = (name: string, data: Uint8Array) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(name, 4);
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(5, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows: number[] = [], kept: number[] = [];
  for (let y = 0; y < 2; y++) {
    rows.push(4 - y * 3);
    kept.push(4 - y * 3);
    for (let i = 0; i < 20; i++) {
      const v = (200 + i * 37 + y * 11) & 255;
      rows.push(v);
      if (i % 4 !== 3) kept.push(v);
    }
  }
  const png = Buffer.concat([Buffer.alloc(8), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from(rows)))]);
  const image = pngImage(png);
  expect(Array.from(inflateSync(image.data))).toEqual(kept);

  const doc = TextView.parse(`${SAMPLE}\n[x](https://x.example)\n`);
  const last = doc.blocks[doc.blocks.length - 1] as { content: { url: string }[] };
  last.content[0].url = "https://x.example/(1) 中";
  const laid = layOut(doc, DEFAULT_LOOK, PAPERS[0], measure);
  const pdf = Buffer.from(writePdf(laid, laid.pages.map(() => image), "标题"));
  const body = pdf.toString("latin1");
  const xref = Number(/startxref\n(\d+)/.exec(body)![1]);
  expect(body.slice(xref, xref + 4)).toBe("xref");
  const offsets = body.slice(xref).match(/\d{10} 00000 n/g)!;
  offsets.forEach((o, i) => expect(body.slice(Number(o.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true));
  expect(body).toContain("/URI (https://x.example/%281%29%20%E4%B8%AD)");
  expect(body).toContain("/Outlines");
  expect(layOut(TextView.parse(""), DEFAULT_LOOK, PAPERS[0], measure).pages.length).toBe(1);
});

test("HTML export escapes text and drops unsafe links", () => {
  const html = toHtml(TextView.parse(SAMPLE + "\n[bad](javascript:alert(1)) `<b>`\n"), "a<b>", DEFAULT_LOOK, PAPERS[1]);
  expect(html).toContain("<title>a&lt;b&gt;</title>");
  expect(html).toContain("<code>&lt;b&gt;</code>");
  expect(html).not.toContain("javascript:");
  expect(html).toContain('href="#footnote-1"');
  expect(html).not.toContain("undefined");
});
