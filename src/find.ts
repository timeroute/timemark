// Find and replace in a note's plain text, used by the preview.
import type { TextViewRange } from "nsh/base";

const fold = (text: string, caseSensitive: boolean) => (caseSensitive ? text : text.toLowerCase());

/** Non-overlapping matches of `query` in `text`. */
export function findRanges(text: string, query: string, caseSensitive: boolean): TextViewRange[] {
  if (!query) return [];
  const hay = fold(text, caseSensitive);
  const needle = fold(query, caseSensitive);
  const found: TextViewRange[] = [];
  let at = 0;
  while (at <= hay.length - needle.length) {
    const start = hay.indexOf(needle, at);
    if (start < 0) break;
    found.push({ start, end: start + needle.length });
    at = start + Math.max(needle.length, 1);
  }
  return found;
}

/** Replaces the match at `index`, or every match when `index` is null. */
export function replaceRanges(text: string, query: string, replacement: string, caseSensitive: boolean, index: number | null) {
  const ranges = findRanges(text, query, caseSensitive);
  if (!ranges.length) return { text, count: 0 };
  const chosen = index == null ? ranges : ranges[index] ? [ranges[index]] : [];
  let next = "";
  let at = 0;
  for (const range of chosen) {
    next += text.slice(at, range.start) + replacement;
    at = range.end;
  }
  return { text: next + text.slice(at), count: chosen.length };
}
