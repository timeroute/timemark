// The single-pane view: a Markdown note edited as formatted text.
import { type Message, t } from "./i18n";
import { cleanup, colorScheme, computed, effect, OffscreenCanvas, openUrl, signal, Text, untracked, View, type ViewRef } from "nsh";
import {
  chain,
  command,
  createRichEditor,
  defineExtension,
  deleteRange,
  findNext,
  findPrev,
  Input,
  insertTable,
  replaceAll,
  replaceNext,
  RichEditor,
  search,
  setSearchState,
  type RichEditorRef,
  type RichEditorSession,
  type RichNodeJSON,
  setLink,
  setSuggestionOpen,
  setTextSelection,
  StarterKit,
  suggestion,
  TableKit,
  toggleMark,
  unsetAllMarks,
  unsetLink,
} from "nsh/base";
import { currentWindow } from "nsh/desktop";
import type { Look } from "./appearance";
import * as appearance from "./appearance";
import { IconButton, icons } from "./icons";
import { anchors, findAnchor } from "./anchors";
import { chosenPaper, paperFor } from "./paper";
import { PreviewTools } from "./preview";
import type { Session } from "./session";
import * as vault from "./vault";

const slash = defineExtension({
  name: "slashCommand",
  priority: 1000,
  addProseMirrorPlugins: () => [suggestion({ key: "slash", char: "/", captureKeys: ["ArrowUp", "ArrowDown", "Enter", "Tab"] })],
});

/** Markdown the view can open and write back unchanged. */
export function viewMarkdown(source: string) {
  const editor = createRichEditor({ extensions: [StarterKit, TableKit.configure({ table: { fullWidth: true } })], content: source, format: "markdown" });
  const written = editor.getMarkdown();
  editor.dispose();
  return written;
}

const trimEnd = (text: string) => text.replace(/\n+$/, "");

/** Whether opening the note in the view would keep its Markdown, ignoring a final newline. */
export const viewKeeps = (source: string) => trimEnd(viewMarkdown(source)) === trimEnd(source);

function nodeSize(node: RichNodeJSON): number {
  if (node.type === "text") return node.text?.length ?? 0;
  if (!node.content) return node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock" ? 2 : 1;
  let size = node.type === "doc" ? 0 : 2;
  for (const child of node.content) size += nodeSize(child);
  return size;
}

/** Document positions of the headings, in outline order. */
export function headingPositions(doc: RichNodeJSON) {
  const found: number[] = [];
  const walk = (node: RichNodeJSON, pos: number) => {
    if (node.type === "heading") found.push(pos);
    if (node.type === "text" || !node.content) return;
    let at = node.type === "doc" ? 0 : pos + 1;
    for (const child of node.content) {
      walk(child, at);
      at += nodeSize(child);
    }
  };
  walk(doc, 0);
  return found;
}

interface SlashItem {
  id: string;
  label: Message;
  keys: string[];
  run: (editor: RichEditorSession) => void;
}

const SLASH: SlashItem[] = [
  { id: "h1", label: "一级标题", keys: ["h1", "heading", "title", "标题", "一级"], run: (editor) => editor.run(command("toggleHeading", { level: 1 })) },
  { id: "h2", label: "二级标题", keys: ["h2", "heading", "标题", "二级"], run: (editor) => editor.run(command("toggleHeading", { level: 2 })) },
  { id: "h3", label: "三级标题", keys: ["h3", "heading", "标题", "三级"], run: (editor) => editor.run(command("toggleHeading", { level: 3 })) },
  { id: "bullet", label: "无序列表", keys: ["ul", "bullet", "list", "列表", "无序"], run: (editor) => editor.run(command("toggleBulletList")) },
  { id: "ordered", label: "有序列表", keys: ["ol", "ordered", "number", "列表", "有序"], run: (editor) => editor.run(command("toggleOrderedList")) },
  { id: "task", label: "任务列表", keys: ["todo", "task", "check", "任务", "待办"], run: (editor) => editor.run(command("toggleTaskList")) },
  { id: "quote", label: "引用", keys: ["quote", "blockquote", "引用"], run: (editor) => editor.run(command("toggleBlockquote")) },
  { id: "code", label: "代码块", keys: ["code", "fence", "代码"], run: (editor) => editor.run(command("toggleCodeBlock")) },
  { id: "table", label: "表格", keys: ["table", "ta", "表格"], run: (editor) => editor.run(insertTable({ rows: 3, cols: 3, withHeaderRow: true })) },
  { id: "divider", label: "分隔线", keys: ["hr", "divider", "rule", "分隔"], run: (editor) => editor.run(command("setHorizontalRule")) },
];

const matching = (query: string) => {
  const needle = query.trim().toLowerCase();
  if (!needle) return SLASH;
  const score = (item: SlashItem) => {
    const keys = item.keys.map((key) => key.toLowerCase());
    if (keys.some((key) => key === needle)) return 0;
    if (keys.some((key) => key.startsWith(needle)) || item.label.startsWith(query.trim())) return 1;
    if (keys.some((key) => key.includes(needle)) || t(item.label).toLowerCase().includes(needle) || item.label.includes(query.trim())) return 2;
    return 9;
  };
  return SLASH.map((item) => ({ item, score: score(item) }))
    .filter((row) => row.score < 9)
    .sort((a, b) => a.score - b.score)
    .map((row) => row.item);
};

function makeEditor(source: string) {
  return createRichEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), TableKit.configure({ table: { fullWidth: true } }), slash],
    plugins: [search()],
    content: source,
    format: "markdown",
  });
}

const plainText = (node: RichNodeJSON): string => (node.type === "text" ? (node.text ?? "") : (node.content ?? []).map(plainText).join(""));

/** Column widths follow the preview: each column takes a share of the table in proportion to its text. */
function fitTables(editor: RichEditorSession, width: number, fontSize: number, family: string) {
  if (width < 80) return false;
  const ruler = new OffscreenCanvas(1, 1).getContext("2d");
  if (!ruler) return false;
  const doc = editor.getJSON();
  let changed = false;
  const walk = (node: RichNodeJSON) => {
    if (node.type === "table") {
      const rows = node.content ?? [];
      const cols = rows.reduce((n, row) => Math.max(n, row.content?.length ?? 0), 0);
      if (!cols) return;
      const pref = Array.from({ length: cols }, () => 24);
      for (const row of rows) {
        (row.content ?? []).forEach((cell, index) => {
          ruler.font = `${cell.type === "tableHeader" ? 600 : 400} ${fontSize}px ${family}`;
          pref[index] = Math.max(pref[index], ruler.measureText(plainText(cell)).width + 24);
        });
      }
      const sum = pref.reduce((total, value) => total + value, 0);
      const widths = pref.map((value) => Math.max(1, Math.round((width * value) / sum)));
      widths[cols - 1] += width - widths.reduce((total, value) => total + value, 0);
      for (const row of rows) {
        (row.content ?? []).forEach((cell, index) => {
          const next = [widths[index]];
          const current = cell.attrs?.colwidth;
          if (!Array.isArray(current) || current[0] !== next[0]) {
            cell.attrs = { ...cell.attrs, colwidth: next };
            changed = true;
          }
        });
      }
      return;
    }
    node.content?.forEach(walk);
  };
  walk(doc);
  if (changed) editor.setContent(doc);
  return changed;
}

/** Formatted editing of the open note. Unedited notes keep their original Markdown. */
export interface ViewFind {
  apply: (query: string, caseSensitive: boolean, replacement: string, jump?: boolean) => { count: number; current: number | null };
  next: () => { count: number; current: number | null };
  prev: () => { count: number; current: number | null };
  replace: (replacement: string) => { count: number; current: number | null };
  replaceAll: (replacement: string) => { count: number; current: number | null };
  clear: () => void;
}

export function NoteView(props: {
  session: Session;
  look: () => Look;
  bind: (jump: (index: number) => void) => void;
  bindFind: (find: ViewFind | null) => void;
}) {
  const { session } = props;
  const tick = signal(0);
  const choice = signal(0);
  const kept = signal(true);
  const linking = signal(false);
  const linkUrl = signal("");
  let linkRange: { from: number; to: number } | null = null;
  let editor = makeEditor(untracked(session.content));
  let original = untracked(session.content);
  let synced = original;
  let path = untracked(session.active);
  const shown = signal(0);
  const paneWidth = signal(0);
  let view: RichEditorRef | undefined;
  let fitted = "";
  // Same reading column as the preview: 720 wide, at least 24 from each side.
  const inset = () => {
    const width = paneWidth();
    if (width <= 0) return 24;
    const column = Math.min(720, Math.max(0, width - 48));
    return Math.round((width - column) / 2);
  };
  let timer: number | undefined;
  let seenKeys = 0;
  const bump = () => tick.update((n) => n + 1);

  const publish = () => {
    const written = editor.getMarkdown();
    if (written === synced) return;
    // Opening can rewrite a trailing newline; keep the file until the text itself changes.
    if (!session.dirty() && trimEnd(written) === trimEnd(original)) return;
    synced = written;
    if (!session.edit(written)) return;
    clearTimeout(timer);
    timer = setTimeout(() => void session.flush(), 700);
  };

  const listen = (sessionEditor: RichEditorSession) => {
    const stop = [
      sessionEditor.on("revision", () => {
        publish();
        bump();
      }),
      sessionEditor.on("selectionUpdate", bump),
      sessionEditor.on("update", bump),
    ];
    return () => stop.forEach((off) => off());
  };
  let deaf = listen(editor);
  kept.set(viewKeeps(original));

  const reload = (source: string) => {
    deaf();
    editor.dispose();
    original = source;
    synced = source;
    editor = makeEditor(source);
    shown.update((n) => n + 1);
    deaf = listen(editor);
    kept.set(viewKeeps(source));
    fitted = "";
    linking.set(false);
    linkRange = null;
    choice.set(0);
    seenKeys = 0;
    bump();
    applyFind();
  };

  effect(() => {
    const next = session.active();
    const text = session.content();
    if (next === path && (text === synced || text === original)) return;
    path = next;
    untracked(() => reload(text));
  });

  cleanup(() => {
    clearTimeout(timer);
    publish();
    deaf();
    editor.dispose();
    props.bindFind(null);
  });

  const jumpTo = (index: number) => {
    const pos = headingPositions(editor.getJSON())[index];
    if (pos === undefined || !view) return;
    const rect = editor.nodeRect(pos) as { y: number } | null;
    if (!rect) {
      view.scrollToPosition(pos, { block: "start", animated: false });
      return;
    }
    view.setScrollOffset({ x: 0, y: Math.max(0, rect.y - 12) });
  };
  props.bind(jumpTo);

  let findQuery = "";
  let findCase = false;
  let findReplace = "";
  const findState = () => {
    const matches = editor.getMatchHighlights();
    const { anchor, head } = editor.selection;
    const from = anchor !== undefined && head !== undefined ? Math.min(anchor, head) : -1;
    const to = anchor !== undefined && head !== undefined ? Math.max(anchor, head) : -1;
    const current = matches.findIndex((match) => match.from === from && match.to === to);
    return { count: matches.length, current: current < 0 ? null : current };
  };
  const revealMatch = () => {
    const { head } = editor.selection;
    if (head !== undefined) view?.scrollToPosition(head, { block: "center", animated: false });
  };
  const applyFind = (jump = true) => {
    editor.run(setSearchState({ search: findQuery, caseSensitive: findCase, replace: findReplace, literal: true }));
    if (findQuery && jump) {
      const matches = editor.getMatchHighlights();
      const { anchor, head } = editor.selection;
      const from = anchor !== undefined && head !== undefined ? Math.min(anchor, head) : 0;
      const to = anchor !== undefined && head !== undefined ? Math.max(anchor, head) : 0;
      const onMatch = matches.some((match) => match.from === from && match.to === to);
      if (!onMatch) {
        const next = matches.find((match) => match.from >= from) ?? matches[0];
        if (next) editor.run(setTextSelection(next.from, next.to));
      }
      revealMatch();
    }
    bump();
    return findState();
  };
  props.bindFind({
    apply: (query, caseSensitive, replacement, jump = true) => {
      findQuery = query;
      findCase = caseSensitive;
      findReplace = replacement;
      return applyFind(jump);
    },
    next: () => {
      editor.run(findNext());
      revealMatch();
      return findState();
    },
    prev: () => {
      editor.run(findPrev());
      revealMatch();
      return findState();
    },
    replace: (replacement) => {
      findReplace = replacement;
      editor.run(setSearchState({ search: findQuery, caseSensitive: findCase, replace: findReplace, literal: true }));
      editor.run(replaceNext());
      revealMatch();
      bump();
      return findState();
    },
    replaceAll: (replacement) => {
      findReplace = replacement;
      editor.run(setSearchState({ search: findQuery, caseSensitive: findCase, replace: findReplace, literal: true }));
      editor.run(replaceAll());
      bump();
      return findState();
    },
    clear: () => {
      findQuery = "";
      editor.run(setSearchState({ search: "" }));
      bump();
    },
  });

  const linkHref = (page: { x: number; y: number }) => {
    const pos = editor.posAtPageCoords(page);
    if (pos == null) return null;
    for (const at of [pos, pos - 1]) {
      if (at < 0) continue;
      const resolved = editor.resolve(at) as { marks?: { type?: string; attrs?: { href?: string } }[] };
      const href = resolved.marks?.find((mark) => mark.type === "link")?.attrs?.href;
      if (href) return href;
    }
    return null;
  };

  const followLink = (href: string) => {
    if (!href.startsWith("#")) {
      openUrl(href).catch(() => {});
      return;
    }
    const text = session.content();
    const target = findAnchor(anchors(text, vault.outline(text)), href);
    if (target && target.item >= 0) jumpTo(target.item);
  };

  const slashState = () => {
    tick();
    return editor.suggestion("slash");
  };
  const items = computed(() => matching(slashState()?.query ?? ""));
  const menuOpen = () => Boolean(slashState()?.active && slashState()?.open && items().length);

  effect(() => {
    const state = slashState();
    if (!state?.active) {
      seenKeys = 0;
      return;
    }
    const list = items();
    untracked(() => setSuggestionOpen(list.length > 0, "slash"));
    if (choice() >= list.length) choice.set(0);
    if (state.keyCount === seenKeys || !state.lastKey) return;
    seenKeys = state.keyCount;
    if (!list.length) return;
    if (state.lastKey === "ArrowDown") choice.set((choice() + 1) % list.length);
    else if (state.lastKey === "ArrowUp") choice.set((choice() + list.length - 1) % list.length);
    else if (state.lastKey === "Enter" || state.lastKey === "Tab") pick(list[choice()] ?? list[0]);
  });

  const pick = (item: SlashItem) => {
    const range = editor.suggestion("slash")?.range;
    if (!range) return;
    editor.run(chain([deleteRange(range), command("focus")]));
    item.run(editor);
    choice.set(0);
    bump();
  };

  const fit = async () => {
    const width = Math.round(paneWidth() - inset() * 2);
    if (width < 80) return;
    const key = `${editor.revision}:${width}:${look().editor_size}:${family()}`;
    if (key === fitted) return;
    fitted = key;
    const { anchor, head } = editor.selection;
    if (fitTables(editor, width, scaled(14), family())) {
      fitted = `${editor.revision}:${width}:${look().editor_size}:${family()}`;
      if (anchor !== undefined && head !== undefined) view?.setSelection(anchor, head);
    }
  };

  effect(() => {
    shown();
    tick();
    look();
    paneWidth();
    untracked(() => void fit());
  });

  const selected = () => {
    tick();
    const { anchor, head } = editor.selection;
    return anchor !== undefined && head !== undefined && anchor !== head;
  };

  const look = () => props.look();
  const scheme = () => (colorScheme() === "dark" ? "dark" : "light");
  const paper = () => paperFor(look(), scheme());
  const styled = () => chosenPaper(look());
  const scaled = (size: number) => Math.round((size * look().editor_size) / appearance.DEFAULT_LOOK.editor_size);
  const body = () => scaled(15);
  const leading = (size: number, ratio: number) => Math.round(size * ratio);
  const family = () => appearance.cssFamily(look().editor_font || look().ui_font || "sans-serif");

  const mark = (name: string, label: string, icon: string) => (
    <IconButton
      testID={`mark:${name}`}
      icon={icon}
      label={label}
      placement="top"
      selected={editor.isActive(name)}
      tone={editor.isActive(name) ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}
      onPress={() => {
        linking.set(false);
        editor.run(toggleMark(name));
        editor.focus();
      }}
    />
  );

  const hrefOf = (raw: string) => {
    const href = raw.trim();
    if (!href) return "";
    if (/^(https?:|mailto:)/i.test(href)) return href;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
    return `https://${href}`;
  };

  const openLink = () => {
    const { anchor, head } = editor.selection;
    if (anchor === undefined || head === undefined || anchor === head) return;
    linkRange = { from: Math.min(anchor, head), to: Math.max(anchor, head) };
    const attrs = editor.getAttributes("link") as { href?: string };
    linkUrl.set(attrs.href ?? "");
    linking.set(true);
  };

  const applyLink = () => {
    if (!linkRange) return;
    const href = hrefOf(linkUrl());
    if (href === null) return;
    editor.run(setTextSelection(linkRange.from, linkRange.to));
    editor.run(href ? setLink({ href }) : unsetLink());
    linking.set(false);
    linkRange = null;
    editor.focus();
    bump();
  };

  const removeLink = () => {
    if (linkRange) editor.run(setTextSelection(linkRange.from, linkRange.to));
    editor.run(unsetLink());
    linking.set(false);
    linkRange = null;
    editor.focus();
    bump();
  };

  const caret = () => {
    tick();
    const state = slashState();
    const { anchor, head } = editor.selection;
    const pos = state?.active ? state.range.from : anchor !== undefined && head !== undefined ? Math.min(anchor, head) : head;
    if (pos === undefined) return null;
    return editor.coordsAtPos(pos) as { x: number; y: number; width: number; height: number } | null;
  };

  const popup = () => {
    const box = caret();
    if (!box || !menuOpen()) return undefined;
    return (
      <View class="absolute" style={{ left: box.x, top: box.y + box.height + 8 }}>
        {slashMenu()}
      </View>
    );
  };

  const bubbleAt = () => {
    tick();
    if (menuOpen() || (!selected() && !linking())) return null;
    const range = linking() && linkRange ? linkRange : null;
    const { anchor, head } = editor.selection;
    const from = range ? range.from : anchor;
    const to = range ? range.to : head;
    if (!linking() && from !== undefined && to !== undefined) {
      const start = Math.min(from, to);
      const end = Math.max(from, to);
      if (editor.getMatchHighlights().some((match) => match.from === start && match.to === end)) return null;
    }
    if (from === undefined || to === undefined) return null;
    const start = editor.pageCoordsAtPos(Math.min(from, to)) as { x: number; y: number; width: number; height: number } | null;
    const end = editor.pageCoordsAtPos(Math.max(from, to)) as { x: number; y: number; width: number; height: number } | null;
    if (!start || !end) return null;
    const width = linking() ? 320 : 228;
    const room = currentWindow().state()?.contentBounds.size.width ?? 1280;
    const place = (left: number, top: number) => ({ left: Math.max(8, Math.min(left, room - width - 8)), top });
    const tall = linking() ? 84 : 44;
    if (start.y > 96) return place(start.x, start.y - tall);
    if (Math.abs(end.y - start.y) < 2 && end.x > start.x + 4) return place(end.x + 10, start.y + Math.max(0, (start.height - 36) / 2));
    return place(start.x, end.y + end.height + 14);
  };

  const slashMenu = () => {
    const list = items();
    return (
      <View testID="slash-menu" class="min-w-[180px] p-1 rounded-[8px] border border-border bg-popover">
        {list.map((item, index) => (
          <View
            testID={`slash:${item.id}`}
            class={`h-[30px] px-2 justify-center rounded-[6px] cursor-pointer ${index === choice() ? "bg-accent" : "hover:bg-muted"}`}
            onPress={() => pick(item)}
          >
            <Text class="text-[13px] text-popover-foreground">{t(item.label)}</Text>
          </View>
        ))}
      </View>
    );
  };

  const formatBubble = () => (
    <View testID="format-bubble" class="gap-1 p-1 rounded-[8px] border border-border bg-popover">
      <View class="flex-row items-center gap-0.5">
        {mark("bold", t("加粗"), icons.bold)}
        {mark("italic", t("斜体"), icons.italic)}
        {mark("strike", t("删除线"), icons.strike)}
        <View class="w-px h-4 bg-border mx-0.5" />
        {mark("code", t("行内代码"), icons.code)}
        <IconButton
          testID="mark:link"
          icon={icons.link}
          label={t("链接")}
          placement="top"
          selected={editor.isActive("link") || linking()}
          tone={editor.isActive("link") || linking() ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}
          onPress={openLink}
        />
        <View class="w-px h-4 bg-border mx-0.5" />
        <IconButton
          testID="mark:clear"
          icon={icons.clear}
          label={t("清除格式")}
          placement="top"
          tone="text-muted-foreground hover:bg-muted hover:text-foreground"
          onPress={() => {
            linking.set(false);
            editor.run(unsetAllMarks());
            editor.focus();
          }}
        />
      </View>
      <If when={linking()}>
        <View class="flex-row items-center gap-1 px-0.5 pb-0.5">
          <Input
            testID="link-url"
            value={linkUrl()}
            placeholder={t("链接地址")}
            accessibilityLabel={t("链接地址")}
            autoFocus
            onChange={(event) => linkUrl.set(event.value)}
            onSubmit={() => applyLink()}
            class="w-[220px] h-[28px] px-2 rounded-[6px] border border-border"
          />
          <IconButton testID="link-apply" icon={icons.check} label={t("确定")} placement="top" onPress={applyLink} />
          <If when={editor.isActive("link")}>
            <IconButton testID="link-remove" icon={icons.close} label={t("移除链接")} placement="top" onPress={removeLink} />
          </If>
        </View>
      </If>
    </View>
  );

  const pane = () => (
    <RichEditor
      ref={(ref) => (view = ref)}
      editor={editor}
      testID="view-editor"
      class="flex-1"
      accessibilityLabel={t("视图")}
      placeholder={t("输入 / 插入内容")}
      autoFocus
      onScroll={() => bump()}
      onMouseUp={(event) => {
        if (event.button !== "left") return;
        if (!event.modifiers.control && !event.modifiers.platform) return;
        const href = linkHref(event.pagePosition);
        if (href) followLink(href);
      }}
      contentLayer={popup()}
      styles={{
        root: { fontFamily: family(), fontSize: body(), lineHeight: leading(body(), look().line_spacing + 0.1), color: styled() ? paper().ink : undefined },
        content: { paddingTop: 24, paddingBottom: 40, paddingLeft: inset(), paddingRight: inset() },
        taskCheckbox: {
          width: 16,
          height: 16,
          marginTop: 3,
          marginRight: 8,
          borderWidth: 1,
          borderRadius: 4,
          borderColor: styled() ? paper().muted : "#8a8a8a",
        },
        taskCheckmark: { fontSize: 11, color: styled() ? paper().bg : undefined },
        nodes: {
          heading: { fontWeight: 600, marginTop: 18, marginBottom: 8 },
          "heading[level=1]": { fontSize: scaled(27), lineHeight: leading(scaled(27), 1.25), marginTop: 2, marginBottom: 12, color: styled() ? paper().heading : undefined },
          "heading[level=2]": { fontSize: scaled(20), lineHeight: leading(scaled(20), 1.35), color: styled() ? paper().heading : undefined },
          "heading[level=3]": { fontSize: scaled(17), lineHeight: leading(scaled(17), 1.35), marginTop: 16, color: styled() ? paper().heading : undefined },
          blockquote: { marginTop: 0, marginBottom: 12, paddingLeft: 14, paddingRight: 12, paddingVertical: 6 },
          bulletList: { marginTop: 2, marginBottom: 12, paddingLeft: 22 },
          orderedList: { marginTop: 2, marginBottom: 12, paddingLeft: 22 },
          taskList: { marginTop: 2, marginBottom: 12 },
          listItem: { marginBottom: 3 },
          taskItem: { marginBottom: 2 },
          codeBlock: {
            marginTop: 2,
            marginBottom: 14,
            paddingTop: 12,
            paddingBottom: 12,
            paddingLeft: 14,
            paddingRight: 14,
            borderRadius: 8,
            fontSize: scaled(13),
            lineHeight: leading(scaled(13), 1.55),
          },
          table: { marginTop: 6, marginBottom: 14, width: "100%", fontSize: scaled(14), lineHeight: leading(scaled(14), 1.55) },
          tableHeader: { fontWeight: 600, paddingLeft: 12, paddingRight: 12, paddingTop: 8, paddingBottom: 8, backgroundColor: styled() ? paper().fill : undefined, color: styled() ? paper().muted : undefined },
          tableCell: { paddingLeft: 12, paddingRight: 12, paddingTop: 8, paddingBottom: 8 },
          "paragraph[textAlign=right]": { textAlign: "right" },
          "paragraph[textAlign=center]": { textAlign: "center" },
          horizontalRule: { marginTop: 16, marginBottom: 16, height: 1, backgroundColor: styled() ? paper().line : undefined },
        },
        marks: { code: { fontSize: scaled(13) } },
      }}
      classes={{
        nodes: {
          blockquote: "border-l-[3px] border-border text-muted-foreground",
          codeBlock: "font-mono bg-muted w-full",
          table: "w-full",
          tableHeader: "bg-muted border-b border-border text-muted-foreground",
          tableCell: "border-b border-border",
          horizontalRule: "w-full bg-border",
        },
        marks: { bold: "font-bold", italic: "italic", strike: "line-through", code: "font-mono bg-muted rounded-[4px]", link: "text-primary underline" },
        taskCheckbox: "border-border checked:bg-primary checked:border-primary",
        taskCheckmark: "text-primary-foreground",
        bulletMarker: "text-muted-foreground",
        orderedMarker: "text-muted-foreground",
      }}
    />
  );

  return (
    <View
      testID="view-pane"
      class="flex-1"
      style={{ backgroundColor: styled()?.bg }}
      onLayout={(event) => paneWidth.set(event.bounds.size.width)}
    >
      <PreviewTools session={session} paper={paper()} />
      <If when={!kept()}>
        <View class="px-4 py-2 border-b border-border bg-card">
          <Text class="text-[12px] text-muted-foreground">{t("这篇笔记含有视图模式会改写的写法。未编辑时仍保存原文。")}</Text>
        </View>
      </If>
      <View class="flex-1">
        <If when={shown() % 2 === 0}>{pane()}</If>
        <If when={shown() % 2 === 1}>{pane()}</If>
      </View>
      <If when={bubbleAt()}>
        <View
          style={{
            position: "fixed",
            left: bubbleAt()!.left,
            top: bubbleAt()!.top,
          }}
        >
          {formatBubble()}
        </View>
      </If>
    </View>
  );
}
