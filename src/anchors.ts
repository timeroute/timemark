// Finds outline headings in the rendered preview.
import { TextView, type TextViewBlock, type TextViewDocument } from "nsh/base";
import { type OutlineItem, slug } from "./vault";

const MARK = /^tmarkx(\d+)x/;
const textOf = (block: TextViewBlock) => TextView.plainText({ blocks: [block] });

export interface Anchor {
  /** The outline item it renders, or -1. */
  item: number;
  /** The top-level block holding it. */
  block: number;
  anchor: string;
  title: string;
}

type HeadingBlock = Extract<TextViewBlock, { type: "heading" }>;

function headingsIn(blocks: TextViewBlock[], visit: (heading: HeadingBlock) => void) {
  for (const block of blocks) {
    if (block.type === "heading") visit(block);
    else if (block.type === "list") for (const item of block.items) headingsIn(item.children, visit);
    else if ("children" in block && block.children) headingsIn(block.children, visit);
  }
}

/** The preview's headings, each tied to its source line through a marked copy of the note. */
export function anchors(markdown: string, items: OutlineItem[]) {
  const source = markdown.split("\n");
  items.forEach((item, index) => {
    source[item.line] = source[item.line].replace(/^( {0,3}#{1,6}[ \t]+)/, `$1tmarkx${index}x `);
  });
  const found: number[] = [];
  headingsIn(TextView.parse(source.join("\n")).blocks, (heading) => {
    const mark = MARK.exec(textOf(heading));
    found.push(mark ? Number(mark[1]) : -1);
  });
  const list: Anchor[] = [];
  TextView.parse(markdown).blocks.forEach((block, at) =>
    headingsIn([block], (heading) => {
      const title = textOf(heading);
      list.push({ item: found[list.length] ?? -1, block: at, anchor: heading.anchor ?? slug(title), title });
    }),
  );
  return list;
}

/** The heading a `#fragment` link names. */
export function findAnchor(list: Anchor[], url: string) {
  let name = url.slice(1);
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep the fragment as written.
  }
  const key = slug(name);
  return list.find((a) => a.anchor === name) ?? list.find((a) => a.anchor === key || slug(a.title) === key);
}

export interface Section {
  document: TextViewDocument;
  /** Its first top-level block. */
  start: number;
  /** The room above it that one `TextView` would have left. */
  gap: number;
  /** How many task items come before it. */
  tasks: number;
  key: string;
}

function countTasks(blocks: TextViewBlock[]): number {
  let count = 0;
  for (const block of blocks) {
    if (block.type === "list") {
      for (const item of block.items) count += (item.checked == null ? 0 : 1) + countTasks(item.children);
    } else if (block.type === "blockquote" || block.type === "details") count += countTasks(block.children);
  }
  return count;
}

// `TextView`'s own spacing: 11.25pt between blocks, plus a heading's top margin.
const [SIZES, ABOVE] = [[0, 27, 20, 17, 15, 15, 15], [0, 1.1, 1.6, 1.4, 1.4, 1.4, 1.4]];
const roomAbove = (level: number, before: TextViewBlock) =>
  Math.max(11.25, SIZES[level] * (before.type === "heading" ? 0.6 : ABOVE[level]));

/** Splits a note before each top-level heading so every section can be scrolled to. */
export function sections(markdown: string, previous: Section[] = []): Section[] {
  const { blocks, footnotes } = TextView.parse(markdown);
  const starts = [0];
  blocks.forEach((block, at) => {
    if (at > 0 && block.type === "heading") starts.push(at);
  });
  let tasks = 0;
  return starts.map((start, i) => {
    const part = blocks.slice(start, starts[i + 1]);
    const head = part[0];
    const document: TextViewDocument =
      i === starts.length - 1 && footnotes?.length ? { blocks: part, footnotes } : { blocks: part };
    const gap = start > 0 && head.type === "heading" ? roomAbove(head.level, blocks[start - 1]) : 0;
    const key = `${start}/${gap}/${tasks}/${JSON.stringify(document)}`;
    const old = previous[i];
    const section = old?.key === key ? old : { document, start, gap, tasks, key };
    tasks += countTasks(part);
    return section;
  });
}
