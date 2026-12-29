import { expect, test } from "nsh/test";
import { anchors, findAnchor, sections } from "./anchors";
import { findRanges, replaceRanges } from "./find";
import { headingPositions, viewKeeps, viewMarkdown } from "./view";
import { createRichEditor, StarterKit, TableKit } from "nsh/base";
import { cssFamily, DEFAULT_LOOK, normalize, parseHex, themeFor } from "./appearance";
import { readFaces } from "./fonts";
import { pickLanguage, setLanguage, t } from "./i18n";
import { EN } from "./messages";
import { objectKey, relativeFromKey, requestTarget, sha256, sign, uriEncode } from "./s3";
import * as vault from "./vault";

test("vault paths cannot escape the root", () => {
  expect(() => vault.resolve("/tmp/vault", "../secret.md")).toThrow();
  expect(() => vault.resolve("/tmp/vault", "notes/../../x.md")).toThrow();
  expect(vault.resolve("/tmp/vault", "notes/today.md")).toMatch(/notes.today\.md$/);
  expect(vault.movedPath("a/b.md", "a", "c")).toBe("c/b.md");
  expect(vault.movedPath("ab/c.md", "a", "c")).toBe("ab/c.md");
});

test("vault keeps notes byte for byte", async () => {
  expect(process.dataDir).toBeNull();
  const root = vault.defaultVault;
  setLanguage("zh");
  await vault.writeNote(root, "dir/note.md", "\uFEFFhello 你好");
  expect(await vault.duplicateNote(root, "dir/note.md")).toBe("dir/note 副本.md");
  const second = await vault.duplicateNote(root, "dir/note.md");
  expect(second).toBe("dir/note 副本 2.md");
  expect(await vault.readNote(root, second)).toBe("\uFEFFhello 你好");
  await vault.writeNote(root, "dir/bad.md", new Uint8Array([0xff, 0xfe]));
  await expect(vault.readNote(root, "dir/bad.md")).rejects.toThrow("UTF-8");
  await vault.deleteEntry(root, "dir");
  expect(await vault.collectMarkdown(root)).toEqual([]);
});

test("languages", () => {
  expect(pickLanguage(["zh-Hans-CN"])).toBe("zh");
  expect(pickLanguage(["zh_TW.UTF-8"])).toBe("zh");
  expect(pickLanguage(["fr-FR", "zh-CN", "en"])).toBe("zh");
  expect(pickLanguage(["en-GB", "zh-CN"])).toBe("en");
  expect(pickLanguage(["de-DE"])).toBe("en");
  const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();
  for (const [chinese, english] of Object.entries<string>(EN)) {
    for (const form of english.split("|")) expect(slots(form)).toBe(slots(chinese));
    expect(/\p{Script=Han}/u.test(english)).toBe(false);
  }
  setLanguage("en");
  expect(t("共 {0} 篇笔记", 1)).toBe("1 note");
  expect(t("共 {0} 篇笔记", 3)).toBe("3 notes");
  expect(t("已打开 {0}", "$&{0}")).toBe("Opened $&{0}");
  setLanguage("zh");
  expect(t("共 {0} 篇笔记", 3)).toBe("共 3 篇笔记");
});

test("markdown helpers", () => {
  expect(vault.toggleTask("- [ ] one\n\n  * [x] two\n", 1, false)).toBe("- [ ] one\n\n  * [ ] two\n");
  expect(vault.outline("# A\n## B \n####### no\n```sh\n# comment\n```\n### C ##")).toEqual([
    { level: 1, title: "A", line: 0 },
    { level: 2, title: "B", line: 1 },
    { level: 3, title: "C", line: 6 },
  ]);
  expect(vault.outline("## **1\\.** 平台定位\n### 2\\. 模块与功能细化\n#### 看 `code` 和 [链接](https://example.com)")).toEqual([
    { level: 2, title: "1. 平台定位", line: 0 },
    { level: 3, title: "2. 模块与功能细化", line: 1 },
    { level: 4, title: "看 code 和 链接", line: 2 },
  ]);
  const md = "Setext\n---\n\n> # quoted\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n---\n\n```\ncode\n\n```\n\n## Same **x**\n\n## Same **x**";
  const list = anchors(md, vault.outline(md));
  expect(list.map((a) => a.item)).toEqual([-1, -1, 0, 1]);
  const parts = sections(md);
  expect(findAnchor(list, "#same-x-1")?.block).toBe(parts[parts.length - 1].start);
  expect(sections(`${md}\n\nmore`, parts)[0]).toBe(parts[0]);
  expect(sections("- [ ] a\n\n> - [x] b\n\n# H")[1].tasks).toBe(2);
  expect(findAnchor(anchors("# 中文 标题", []), "#" + encodeURIComponent("中文-标题"))?.block).toBe(0);
  expect(vault.wordCount("你 好\n😀")).toBe(3);
  expect(findRanges("Alpha alpha", "alpha", false)).toEqual([{ start: 0, end: 5 }, { start: 6, end: 11 }]);
  expect(replaceRanges("Alpha alpha", "alpha", "beta", false, 1)).toEqual({ text: "Alpha beta", count: 1 });
  expect(replaceRanges("Alpha alpha", "alpha", "beta", true, null)).toEqual({ text: "Alpha beta", count: 1 });
});

test("view markdown", () => {
  const welcome = "# 欢迎\n\n正文\n";
  expect(viewKeeps(welcome)).toBe(true);
  expect(viewKeeps("第一行  \n第二行\n")).toBe(false);
  expect(viewMarkdown("- [ ] todo\n")).toBe("- [ ] todo\n");
  const editor = createRichEditor({ extensions: [StarterKit, TableKit], content: "# Start\n\npara\n\n## Deep End\n", format: "markdown" });
  expect(headingPositions(editor.getJSON())).toEqual([0, 13]);
  editor.dispose();
});

test("signs the AWS get-vanilla example", () => {
  const request = `GET\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\n${sha256("")}`;
  const toSign = `AWS4-HMAC-SHA256\n20150830T123600Z\n20150830/us-east-1/service/aws4_request\n${sha256(request)}`;
  expect(sign("wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", "20150830", "us-east-1", "service", toSign)).toBe(
    "5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31",
  );
});

test("S3 keys and targets", () => {
  expect(objectKey("notes", "a/b.md")).toBe("notes/a/b.md");
  expect(relativeFromKey("notes/", "notes/a/b.md")).toBe("a/b.md");
  expect(relativeFromKey("notes", "notes2/a.md")).toBeNull();
  expect(uriEncode("a b/(c)!*'~", false)).toBe("a%20b/%28c%29%21%2A%27~");
  const config = { endpoint: "https://s3.amazonaws.com:443/", region: "", bucket: "b", access_key: "", secret_key: "", prefix: "", path_style: false };
  expect(requestTarget(config, "", []).url).toBe("https://b.s3.amazonaws.com/");
});

test("appearance values", () => {
  expect(parseHex("#1a2B3c")).toBe(0x1a2b3c);
  expect(parseHex("+12345")).toBeNull();
  expect(cssFamily("Fira Code")).toBe('"Fira Code", sans-serif');
  expect(normalize({ editor_size: 99 }).editor_size).toBe(28);
  const theme = themeFor({ ...DEFAULT_LOOK, accent: 0x123456, ui_font: "Noto Sans" });
  expect(theme.cssVars.dark?.primary).toBe("#123456");
  expect(theme.cssVars.theme?.["font-sans"]).toContain("Noto Sans");
});

test("reads a family from a font file", () => {
  const bytes = new Uint8Array(44 + 20 + 32);
  const view = new DataView(bytes.buffer);
  view.setUint16(4, 2);
  view.setUint32(12, 0x6e616d65);
  view.setUint32(20, 44);
  view.setUint32(28, 0x706f7374);
  view.setUint32(36, 66);
  // name table: one UTF-16 record "Ab"
  [0, 1, 18, 3, 1, 0x409, 1, 4, 0, 65, 98].forEach((v, i) => view.setUint16(44 + i * 2, v));
  view.setUint32(66 + 12, 1);
  expect(readFaces(bytes)).toEqual([{ family: "Ab", monospaced: true }]);
});
