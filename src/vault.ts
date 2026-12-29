// Local markdown vault: a folder of notes on disk.
import { type LanguageChoice, validChoice, msg, t } from "./i18n";
import { Buffer } from "buffer";
import { randomUUID } from "crypto";
import fs from "fs/promises";
import { Storage } from "nsh";
import type { TreeItem } from "nsh/base";
import { basename, dirname, isAbsolute, join } from "path";
import { DEFAULT_LOOK, type Look, normalize, withDefaults } from "./appearance";
import { byCodePoint, type S3Config } from "./s3";

const SETTINGS_KEY = "timemark.settings";
const VAULT_KEY = "timemark.vault";
const LAST_NOTE_KEY = "timemark.last-note";

export interface Settings {
  s3: S3Config;
  auto_upload: boolean;
  sidebar_width: number;
  language: LanguageChoice;
  look: Look;
}

const DEFAULT_SETTINGS: Settings = {
  s3: {
    endpoint: "https://s3.amazonaws.com",
    region: "us-east-1",
    bucket: "",
    access_key: "",
    secret_key: "",
    prefix: "",
    path_style: true,
    user_agent: "",
  },
  auto_upload: false,
  sidebar_width: 260,
  language: "system",
  look: DEFAULT_LOOK,
};

const WELCOME = msg("# 欢迎使用时光笔记\n\n这是本地仓库中的第一篇笔记。\n\n- 左侧浏览文件\n- 中间直接在视图里写 Markdown\n- 在设置里配置 S3，把仓库备份到对象存储\n\n试试写下今天的想法。\n");

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function attempt<T>(what: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new Error(t("{0}：{1}", what, messageOf(error)));
  }
}

const windows = process.platform === "windows";

/** Without a data directory (the headless test runner), a scratch one per launch. */
export const defaultVault = join(
  process.dataDir ??
    join(process.env.TMPDIR || process.env.TEMP || (windows ? "C:\\Windows\\Temp" : "/tmp"), "timemark", randomUUID()),
  "vault",
);

export interface Stored {
  settings: Settings;
  vault: string;
  lastNote: string | null;
}

export async function loadStored(): Promise<Stored> {
  const get = (key: string) => Storage.getItem(key).catch(() => null);
  const [raw, vault, lastNote] = await Promise.all([get(SETTINGS_KEY), get(VAULT_KEY), get(LAST_NOTE_KEY)]);
  let saved: Partial<Settings> | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const settings = withDefaults(DEFAULT_SETTINGS, saved);
  settings.s3 = withDefaults(DEFAULT_SETTINGS.s3, saved?.s3);
  settings.look = normalize(saved?.look);
  if (!validChoice(settings.language)) settings.language = "system";
  return { settings, vault: vault && isAbsolute(vault) ? vault : defaultVault, lastNote };
}

export const saveSettings = (settings: Settings) => Storage.setItem(SETTINGS_KEY, JSON.stringify(settings));

export function saveVaultPath(path: string) {
  Storage.setItem(VAULT_KEY, path).catch(() => {});
}

export function saveLastNote(path: string | null) {
  (path === null ? Storage.removeItem(LAST_NOTE_KEY) : Storage.setItem(LAST_NOTE_KEY, path)).catch(() => {});
}

export async function ensureVault(root: string) {
  await attempt(t("无法创建仓库"), fs.mkdir(root, { recursive: true }));
  const entries = await attempt(t("无法读取仓库"), fs.readdir(root));
  if (entries.length === 0) await attempt(t("无法写入欢迎笔记"), fs.writeFile(join(root, `${t("欢迎")}.md`), t(WELCOME)));
}

export async function scanTree(root: string, folder = ""): Promise<TreeItem[]> {
  const dir = folder ? resolve(root, folder) : root;
  const entries = await attempt(t("无法读取 {0}", dir), fs.readdir(dir, { withFileTypes: true }));
  entries.sort((a, b) => byCodePoint(a.name, b.name));
  const folders: TreeItem[] = [];
  const files: TreeItem[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const id = child(folder, entry.name);
    if (entry.isDirectory()) {
      folders.push({ id, label: entry.name, children: await scanTree(root, id), expandable: true });
    } else if (isMarkdown(entry.name)) {
      files.push({ id, label: displayName(entry.name) });
    }
  }
  return [...folders, ...files];
}

export const isMarkdown = (name: string) => /.\.(md|markdown)$/i.test(name);

const extensionOf = (name: string) => {
  const at = name.lastIndexOf(".");
  return at > 0 ? name.slice(at + 1) : "";
};

const stemOf = (name: string) => {
  const ext = extensionOf(name);
  return ext ? name.slice(0, -ext.length - 1) : name;
};

export const displayName = (name: string) => name.replace(/\.(md|markdown)$/, "");

const child = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

export function resolve(root: string, relative: string): string {
  const parts = relative.split("/");
  const bad = (part: string) =>
    part === "" || part === "." || part === ".." || part.includes("\0") || (windows && /[\\:]/.test(part));
  if (parts.some(bad)) throw new Error(t("路径无效"));
  return join(root, ...parts);
}

export const baseName = (relative: string) => relative.slice(relative.lastIndexOf("/") + 1);

export function parentFolder(relative: string, isDir = false) {
  if (isDir) return relative;
  const at = relative.lastIndexOf("/");
  return at < 0 ? "" : relative.slice(0, at);
}

export async function kindOf(path: string): Promise<"dir" | "file" | null> {
  try {
    const stats = await fs.stat(path);
    return stats.isDirectory() ? "dir" : stats.isFile() ? "file" : null;
  } catch {
    return null;
  }
}

export async function readNote(root: string, relative: string) {
  const path = resolve(root, relative);
  const bytes = await attempt(t("无法读取笔记"), fs.readFile(path));
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("utf8");
  // Opening damaged text would destroy it on the next save.
  if (text.includes("\uFFFD") && Buffer.byteLength(text) !== bytes.byteLength) {
    throw new Error(t("无法读取笔记：文件不是 UTF-8 编码"));
  }
  return text;
}

export async function writeNote(root: string, relative: string, content: string | Uint8Array) {
  const path = resolve(root, relative);
  await attempt(t("无法创建目录"), fs.mkdir(dirname(path), { recursive: true }));
  await attempt(t("无法保存笔记"), fs.writeFile(path, content));
}

export async function createNote(root: string, folder: string, name: string) {
  const relative = child(folder, markdownFileName(name));
  const path = resolve(root, relative);
  if (await fs.exists(path)) throw new Error(t("同名笔记已经存在"));
  await attempt(t("无法创建目录"), fs.mkdir(dirname(path), { recursive: true }));
  await attempt(t("无法创建笔记"), fs.writeFile(path, `# ${stemOf(basename(path))}\n\n`));
  return relative;
}

export async function createFolder(root: string, folder: string, name: string) {
  const relative = child(folder, cleanName(name));
  const path = resolve(root, relative);
  if (await fs.exists(path)) throw new Error(t("同名文件夹已经存在"));
  await attempt(t("无法创建文件夹"), fs.mkdir(path, { recursive: true }));
  return relative;
}

export async function renameEntry(root: string, relative: string, name: string) {
  const path = resolve(root, relative);
  const next = child(
    parentFolder(relative),
    (await kindOf(path)) === "dir" ? cleanName(name) : markdownFileName(name),
  );
  const target = resolve(root, next);
  if (target === path) return next;
  if (await fs.exists(target)) throw new Error(t("目标名称已经存在"));
  await attempt(t("无法重命名"), fs.rename(path, target));
  return next;
}

/** Copies a note beside itself under a free name. */
export async function duplicateNote(root: string, relative: string) {
  const path = resolve(root, relative);
  const name = baseName(relative);
  const bytes = await attempt(t("无法创建副本"), fs.readFile(path));
  for (let index = 1; ; index++) {
    const count = index === 1 ? "" : ` ${index}`;
    const copy = child(parentFolder(relative), `${stemOf(name)} ${t("副本")}${count}.${extensionOf(name) || "md"}`);
    const target = resolve(root, copy);
    if (!(await fs.exists(target))) {
      await attempt(t("无法创建副本"), fs.writeFile(target, bytes));
      return copy;
    }
  }
}

/** Whether `path` is `entry` or inside it. */
export const isWithin = (path: string, entry: string) => path === entry || path.startsWith(`${entry}/`);

/** Where `path` is after `from` was renamed to `to`. */
export const movedPath = (path: string, from: string, to: string) =>
  isWithin(path, from) ? to + path.slice(from.length) : path;

export async function deleteEntry(root: string, relative: string) {
  const path = resolve(root, relative);
  const folder = (await attempt(t("无法删除"), fs.lstat(path))).isDirectory();
  await attempt(folder ? t("无法删除文件夹") : t("无法删除笔记"), folder ? removeTree(path) : fs.unlink(path));
}

async function removeTree(dir: string): Promise<void> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    await (entry.isDirectory() ? removeTree(path) : fs.unlink(path));
  }
  await fs.rmdir(dir);
}

export async function uniqueNoteName(root: string, folder: string) {
  for (let index = 0; index < 1000; index++) {
    const name = `${t("未命名")}${index ? ` ${index}` : ""}.md`;
    if (!(await fs.exists(resolve(root, child(folder, name))))) return name;
  }
  return `${t("未命名")}.md`;
}

/** The notes of a scanned tree, in path order. */
export function notesIn(tree: TreeItem[]): string[] {
  const files: string[] = [];
  const walk = (items: TreeItem[]) => {
    for (const item of items) item.expandable ? walk(item.children ?? []) : files.push(item.id);
  };
  walk(tree);
  return files.sort(byCodePoint);
}

export function foldersIn(tree: TreeItem[], into = new Set<string>()) {
  for (const item of tree) {
    if (!item.expandable) continue;
    into.add(item.id);
    foldersIn(item.children ?? [], into);
  }
  return into;
}

export const collectMarkdown = async (root: string) => notesIn(await scanTree(root));

export interface SearchHit {
  path: string;
  line: number;
  preview: string;
  /** The path matched. */
  byName?: boolean;
}

function lines(text: string) {
  if (text === "") return [];
  const all = text.split(/\r?\n/);
  if (text.endsWith("\n")) all.pop();
  return all;
}

export async function searchVault(root: string, query: string, cancelled = () => false) {
  const needle = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  if (!needle) return hits;
  for (const path of await collectMarkdown(root)) {
    if (cancelled()) break;
    const content = await readNote(root, path).catch(() => "");
    if (path.toLowerCase().includes(needle)) hits.push({ path, line: 1, preview: "", byName: true });
    const all = lines(content);
    for (let i = 0; i < all.length; i++) {
      if (all[i].toLowerCase().includes(needle)) {
        hits.push({ path, line: i + 1, preview: Array.from(all[i].trim()).slice(0, 80).join("") });
      }
      if (hits.length >= 200) return hits;
    }
  }
  return hits;
}

export interface OutlineItem {
  level: number;
  title: string;
  /** The source line, from 0. */
  line: number;
}

/** The text a heading shows, without the Markdown that formats it. */
export function headingText(raw: string) {
  let text = raw;
  for (let i = 0; i < 8; i++) {
    const next = text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1$2")
      .replace(/(^|[^A-Za-z0-9_])_([^_]+)_/g, "$1$2")
      .replace(/\\([\\`*_{}\[\]()#+\-.!|<>])/g, "$1");
    if (next === text) break;
    text = next;
  }
  return text.trim();
}

/** The `#` headings of a note, outside fenced code. */
export function outline(markdown: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  let fence = "";
  lines(markdown).forEach((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      return;
    }
    if (marker && !(marker[1][0] === "`" && marker[2].includes("`"))) {
      fence = marker[1];
      return;
    }
    const match = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line);
    if (!match) return;
    const title = headingText(match[2].trim().replace(/(^|[ \t]+)#+$/, "").trim());
    if (title) items.push({ level: match[1].length, title, line: index });
  });
  return items;
}

/** GitHub's anchor for a heading's text. */
export const slug = (text: string) =>
  text.trim().replace(/[^ \p{L}\p{N}_-]/gu, "").replaceAll(" ", "-").toLowerCase();

export function wordCount(markdown: string) {
  return markdown.replace(/\s+|[\uDC00-\uDFFF]/g, "").length;
}

export function toggleTask(markdown: string, index: number, checked: boolean) {
  let seen = 0;
  return markdown.replace(/^(\s*)([-*]) \[[ xX]\] /gm, (task, indent, bullet) =>
    seen++ === index ? `${indent}${bullet} [${checked ? "x" : " "}] ` : task,
  );
}

function markdownFileName(name: string) {
  const clean = cleanName(name);
  return isMarkdown(clean) ? clean : `${clean}.md`;
}

function cleanName(name: string) {
  const clean = name.trim();
  if (!clean || clean === "." || clean === ".." || /[/\\]/.test(clean)) {
    throw new Error(t("名称不能为空，也不能包含路径分隔符"));
  }
  return clean;
}
