// Timemark: a Markdown notes app with a local vault and S3 archive.
import { type Message, msg, setLanguage, t } from "./src/i18n";
import { cleanup, colorScheme, computed, effect, keymap, mount, openUrl, Scroll, type ScrollRef, type Signal, signal, Text, untracked, View, type ViewRef } from "nsh";
import { Button, Editor, type EditorRef, Input, Menu, MenuItem, ResizablePanel, ResizablePanelGroup, TextView, type TextViewRef, Tree } from "nsh/base";
import { FindBar } from "./src/findbar";
import { findRanges, replaceRanges } from "./src/find";
import { NoteView, type ViewFind } from "./src/view";
import { currentWindow } from "nsh/desktop";
import { anchors, findAnchor, type Section, sections } from "./src/anchors";
import * as appearance from "./src/appearance";
import { Hint, Icon, IconButton, icons } from "./src/icons";
import { chosenPaper, paperFor, recolor, styledPreview } from "./src/paper";
import { Modal, Preferences, PreferencesDialog } from "./src/preferences";
import { PreviewTools } from "./src/preview";
import * as s3 from "./src/s3";
import { type NameKind, Session } from "./src/session";
import * as vault from "./src/vault";

type Pane = "files" | "search" | "archive";
type ViewMode = "edit" | "view" | "preview";

function App() {
  const session = signal<Session | null>(null);
  console.info("timemark: loading stored state");
  vault.loadStored().then(
    (stored) => {
      console.info("timemark: stored state ready", stored.vault);
      session.set(new Session(stored));
    },
    (error) => console.error("timemark: stored state failed", vault.messageOf(error)),
  );
  return (
    <View class="flex-1 bg-background text-foreground">
      <If when={session()}>{(ready) => <Workspace session={ready()} />}</If>
    </View>
  );
}

/** The notes workspace: ribbon, file tree, editor, and outline. */
function Workspace(props: { session: Session }) {
  const session = props.session;
  const pane = signal<Pane>("files");
  const query = signal("");
  const hits = signal<vault.SearchHit[]>([]);
  const remote = signal<string[]>([]);
  const prefs = new Preferences(session, remote);

  const languageChoice = computed(() => session.settings().language);
  effect(() => {
    if (!setLanguage(languageChoice())) return;
    // Messages already shown are in the old language.
    untracked(() => {
      prefs.clearMessage();
      if (session.dirty()) session.status.set(t("未保存"));
      else session.status.set(session.active() ?? t("仓库已就绪"));
    });
  });
  const window = currentWindow();
  effect(() => window.set({ title: t("时光笔记") }));
  effect(() => appearance.apply(session.look()));
  session.start();
  keymap.bind({
    "mod+s": () => void session.save(),
    "mod+,": () => prefs.show(),
    "mod+n": () => session.createHere("note"),
  }, { when: "always", overFocused: true });

  const showArchive = async () => {
    pane.set("archive");
    const config = session.settings().s3;
    if (!s3.ready(config)) {
      remote.set([]);
      session.status.set(t("请先在设置中配置 S3"));
      return;
    }
    try {
      const objects = await s3.listObjects(config);
      remote.set(objects.map(s3.describe));
      session.status.set(t("远端 {0} 个对象", objects.length));
    } catch (error) {
      session.status.set(vault.messageOf(error));
    }
  };

  let searches = 0;
  const search = async (text: string) => {
    query.set(text);
    const mine = ++searches;
    const stale = () => mine !== searches;
    try {
      const found = await vault.searchVault(session.vault(), text, stale);
      if (!stale()) hits.set(found);
    } catch (error) {
      session.status.set(vault.messageOf(error));
    }
  };

  const ribbon = (icon: string, label: string, on: () => boolean, press: () => unknown) => (
    <IconButton
      icon={icon}
      label={label}
      placement="right"
      side={36}
      size={20}
      selected={on()}
      tone={on() ? "bg-sidebar-accent text-primary" : undefined}
      onPress={press}
    />
  );

  const words = computed(() => vault.wordCount(session.content()));

  return (
    <View class={`flex-1 ${appearance.uiFontClass(session.look())}`}>
      <View class="flex-1 flex-row">
        <View class="w-[48px] shrink-0 bg-sidebar border-r border-sidebar-border items-center py-3 gap-2">
          {ribbon(icons.files, t("文件"), () => pane() === "files", () => pane.set("files"))}
          {ribbon(icons.search, t("搜索"), () => pane() === "search", () => pane.set("search"))}
          {ribbon(icons.archive, t("存档"), () => pane() === "archive", showArchive)}
          <View class="flex-1" />
          {ribbon(icons.settings, t("设置"), prefs.open, () => prefs.show())}
        </View>
        <ResizablePanelGroup axis="horizontal" class="flex-1" handleClass="bg-border" handleAccessibilityLabel={t("调整侧栏宽度")}>
          <ResizablePanel
            size={session.settings().sidebar_width}
            minSize={180}
            maxSize={420}
            onResize={(e) => void session.updateSettings({ sidebar_width: e.size })}
          >
            <View class="flex-1 bg-sidebar">
              <If when={pane() === "files"}>
                <FilesPane session={session} />
              </If>
              <If when={pane() === "search"}>
                <View class="flex-1 p-3 gap-2">
                  <Heading title={t("搜索")} />
                  <Input
                    value={query()}
                    placeholder={t("搜索笔记")}
                    testID="search-input"
                    onChange={(e) => void search(e.value)}
                    class="w-full px-2 py-1 rounded-[6px] bg-background border border-border"
                  />
                  <Scroll class="flex-1">
                    <View class="gap-1">
                      <Each of={hits()} key="index">
                        {(hit) => (
                          <View
                            class="p-2 rounded-[6px] hover:bg-sidebar-accent"
                            onPress={() => void session.openNote(hit().path)}
                          >
                            <Text class="text-[12px] text-foreground">{hit().path}</Text>
                            <Text class="text-[11px] text-muted-foreground">{`${hit().line} · ${hit().byName ? t("文件名匹配") : hit().preview}`}</Text>
                          </View>
                        )}
                      </Each>
                    </View>
                  </Scroll>
                </View>
              </If>
              <If when={pane() === "archive"}>
                <View class="flex-1 p-3 gap-2">
                  <View class="flex-row items-center justify-between">
                    <Heading title={t("S3 对象")} />
                    <IconButton icon={icons.vault} label={t("仓库设置")} onPress={() => prefs.show("vault")} />
                  </View>
                  <Text class="text-[12px] text-muted-foreground">{session.status()}</Text>
                  <Scroll class="flex-1">
                    <View class="gap-1">
                      <Each of={remote()}>
                        {(line) => <Text class="text-[12px] text-sidebar-foreground">{line()}</Text>}
                      </Each>
                    </View>
                  </Scroll>
                </View>
              </If>
            </View>
          </ResizablePanel>
          <ResizablePanel>
            <Main session={session} showFiles={() => pane.set("files")} />
          </ResizablePanel>
        </ResizablePanelGroup>
      </View>
      <View class="h-[28px] px-3 gap-3 flex-row items-center justify-between border-t border-border bg-card">
        <Text class="flex-1 truncate text-[11px] text-muted-foreground">{session.status()}</Text>
        <Text class="text-[11px] text-muted-foreground">
          {`${session.active() ?? session.vault()}  ·  ${session.dirty() ? t("未保存") : t("已保存")}  ·  ${t("{0} 字", words())}`}
        </Text>
      </View>
      <If when={prefs.open()}>
        <PreferencesDialog prefs={prefs} />
      </If>
      <If when={session.nameOpen()}>
        <NameDialog session={session} />
      </If>
    </View>
  );
}

function Heading(props: { title: string }) {
  return <Text class="text-[12px] font-semibold text-muted-foreground">{props.title}</Text>;
}

function FilesPane(props: { session: Session }) {
  const session = props.session;
  const withSelection = (act: (path: string) => unknown) => {
    const path = session.selected();
    if (path !== null) act(path);
  };
  return (
    <View class="flex-1">
      <View class="h-[40px] shrink-0 pl-3 pr-2 flex-row items-center justify-between">
        <Text class="text-[14px] font-semibold text-sidebar-foreground">{t("时光笔记")}</Text>
        <View class="flex-row gap-1">
          <IconButton icon={icons.new_note} label={t("新建笔记")} onPress={() => session.createHere("note")} />
          <IconButton icon={icons.new_folder} label={t("新建文件夹")} onPress={() => session.createHere("folder")} />
        </View>
      </View>
      <View
        class="flex-1"
        testID="files-area"
        focusable={false}
        onPress={(e) => {
          if (e.clickCount === 2) session.quickNote();
        }}
        onContextMenu={(e) => session.blankMenu(e)}
      >
        <Tree
          class="flex-1 px-[6px]"
          items={session.items()}
          expanded={session.expanded()}
          selected={session.selected()}
          onExpandedChange={(e) => session.expanded.set(e.expanded)}
          onSelectedChange={(e) => session.selected.set(e.selected)}
          onItemPress={(e) => {
            if (e.clicks < 2) session.openNote(e.id);
          }}
          onAction={(e) => void session.openNote(e.id)}
          accessibilityLabel={t("文件树")}
          itemClass="rounded-md hover:bg-sidebar-accent selected:bg-accent selected:hover:bg-accent"
          renderItem={(entry) => {
            const lit = computed(() => session.selected() === entry.id);
            const icon = () =>
              !entry.folder ? icons.file : session.expanded().includes(entry.id) ? icons.open_vault : icons.folder;
            return (
              <View
                class={`flex-row items-center gap-2 h-[28px] pr-2 cursor-pointer ${lit() ? "text-primary" : "text-muted-foreground"}`}
                style={{ paddingLeft: 8 + 14 * entry.depth }}
                onContextMenu={(e) => session.entryMenu(entry.id, e)}
              >
                <Icon of={icon()} size={15} />
                <Text class={`shrink text-[13px] truncate ${lit() ? "text-accent-foreground" : "text-sidebar-foreground"}`}>
                  {entry.label}
                </Text>
              </View>
            );
          }}
        />
      </View>
      <View class="flex-row gap-1 p-2 border-t border-border">
        <IconButton icon={icons.rename} label={t("重命名")} onPress={() => withSelection((p) => session.rename(p))} />
        <IconButton icon={icons.delete} label={t("删除")} onPress={() => withSelection((p) => session.delete(p))} />
        <IconButton icon={icons.open_vault} label={t("打开仓库")} onPress={() => session.openVault()} />
      </View>
    </View>
  );
}

const MODES: [ViewMode, string, Message][] = [
  ["edit", icons.edit, msg("源码")],
  ["view", icons.view, msg("视图")],
  ["preview", icons.preview, msg("预览")],
];

const LIT = "bg-accent text-accent-foreground";

/** The open notes, scrolling sideways when they outgrow the bar. */
function Tabs(props: { session: Session; showFiles: () => void }) {
  const session = props.session;
  const views = new Map<string, ViewRef>();
  effect(() => {
    const path = session.active();
    session.tabs();
    if (path === null) return;
    // After the new tab is mounted.
    const timer = setTimeout(() => views.get(path)?.reveal({ horizontal: "nearest" }), 0);
    return () => clearTimeout(timer);
  });

  return (
    <Scroll horizontal testID="tabs" class="flex-1 min-w-0 h-full" bounces={false}>
      <View class="flex-row items-center">
        <Each of={session.tabs()}>
          {(path) => {
            const id = untracked(path);
            const current = () => session.active() === id;
            cleanup(() => views.delete(id));
            return (
              <View
                ref={(node) => views.set(id, node)}
                testID={`tab:${id}`}
                class={`shrink-0 flex-row items-center gap-1 px-3 h-[39px] ${current() ? "bg-background" : "bg-card"}`}
                onPress={() => void session.openNote(id)}
                onContextMenu={(e) => session.tabMenu(id, e, () => props.showFiles())}
                onAuxClick={(e) => {
                  if (e.button === "middle") session.closeTab(id);
                }}
              >
                <Text class="max-w-[200px] truncate text-[13px]">
                  {vault.displayName(vault.baseName(id)) + (current() && session.dirty() ? " •" : "")}
                </Text>
                <IconButton icon={icons.close} label={t("关闭标签页")} side={20} size={13} onPress={() => session.closeTab(id)} />
              </View>
            );
          }}
        </Each>
      </View>
    </Scroll>
  );
}

function Main(props: { session: Session; showFiles: () => void }) {
  const session = props.session;
  const mode = signal<ViewMode>("view");
  const outlineOpen = signal(true);
  const findOpen = signal(false);
  const replaceOpen = signal(false);
  const opened = computed(() => session.active() !== null);
  const headings = computed(() => vault.outline(session.content()));
  const current = () => MODES.find(([value]) => value === mode())!;
  let jump = (_index: number) => {};
  const openFind = (replace: boolean) => {
    if (!opened()) return;
    findOpen.set(true);
    if (replace) replaceOpen.set(true);
  };
  keymap.bind({
    "mod+f": () => openFind(false),
    "mod+h": () => openFind(true),
  }, { when: "always", overFocused: true });

  return (
    <View class="flex-1">
      <View class="h-[40px] shrink-0 flex-row items-center border-b border-border bg-card">
        <Tabs session={session} showFiles={() => props.showFiles()} />
        <View class="shrink-0 flex-row items-center gap-1 px-2">
          <Menu
            align="end"
            offset={4}
            popupClass="min-w-[160px] p-1 rounded-lg border border-border bg-popover text-popover-foreground shadow-lg"
            trigger={
              <View
                testID="mode-menu"
                accessibilityLabel={t("模式")}
                tooltip={<Hint label={t(current()[2])} placement="bottom" />}
                class={`w-[28px] h-[28px] items-center justify-center rounded-[6px] cursor-pointer ${LIT}`}
              >
                <Icon of={current()[1]} size={16} />
              </View>
            }
          >
            {MODES.map(([value, icon, label]) => (
              <MenuItem
                testID={`mode:${value}`}
                role="menuitemradio"
                checked={mode() === value}
                onSelect={() => mode.set(value)}
                class="h-[30px] px-2 gap-2 flex-row items-center rounded-md cursor-pointer focus:bg-muted hover:bg-muted"
              >
                <Icon of={icon} size={15} />
                <Text class="flex-1 text-[13px]">{t(label)}</Text>
                <If when={mode() === value}>
                  <View class="text-primary">
                    <Icon of={icons.check} size={14} />
                  </View>
                </If>
              </MenuItem>
            ))}
          </Menu>
          <IconButton
            testID="find-open"
            icon={icons.search}
            label={t("查找")}
            onPress={() => openFind(false)}
          />
          <IconButton
            icon={icons.outline}
            label={t("大纲")}
            selected={outlineOpen()}
            tone={outlineOpen() ? LIT : undefined}
            onPress={() => outlineOpen.update((open) => !open)}
          />
        </View>
      </View>
      <View class="flex-1 flex-row">
        <If
          when={opened()}
          else={
            <View class="flex-1 items-center justify-center">
              <Text class="text-muted-foreground">{t("没有打开的笔记")}</Text>
            </View>
          }
        >
          <NoteArea
            session={session}
            mode={mode}
            bind={(to) => (jump = to)}
            findOpen={findOpen}
            replaceOpen={replaceOpen}
          />
        </If>
        <If when={outlineOpen()}>
          <View class="w-[200px] border-l border-border bg-card p-3 gap-1">
            <Heading title={t("大纲")} />
            <Scroll class="flex-1">
              <View class="gap-[2px]">
                <Each of={headings()} key="index">
                  {(heading, index) => (
                    <View
                      testID={`outline:${index()}`}
                      class="py-1 pr-2 rounded-[6px] cursor-pointer text-foreground hover:bg-sidebar-accent"
                      style={{ paddingLeft: 6 + 12 * (heading().level - 1) }}
                      onPress={() => jump(index())}
                    >
                      <Text class="text-[12px]">{heading().title}</Text>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        </If>
      </View>
    </View>
  );
}

function NoteArea(props: {
  session: Session;
  mode: Signal<ViewMode>;
  bind: (jump: (index: number) => void) => void;
  findOpen: Signal<boolean>;
  replaceOpen: Signal<boolean>;
}) {
  const { session, mode, findOpen, replaceOpen } = props;
  const query = signal("");
  const replacement = signal("");
  const caseSensitive = signal(false);
  const found = signal({ count: 0, current: null as number | null });
  let viewFind: ViewFind | undefined;
  let sourceSearch = { count: 0, current: null as number | null };
  const look = session.look;
  const styles = computed(() => styledPreview(look()));
  const scheme = () => (colorScheme() === "dark" ? "dark" : "light");
  const paper = computed(() => paperFor(look(), scheme()));
  const chosen = computed(() => chosenPaper(look()));
  let timer: number | undefined;
  let editorRef: EditorRef | undefined;
  let showBlock = (_block: number) => {};
  let jumpView = (_index: number) => {};
  cleanup(() => clearTimeout(timer));

  const jump = (index: number, known?: ReturnType<typeof anchors>) => {
    const text = session.content();
    const items = vault.outline(text);
    const item = items[index];
    if (!item) return;
    if (mode() === "view") {
      jumpView(index);
      return;
    }
    if (editorRef && mode() === "edit") {
      const at = { line: item.line, column: 0 };
      editorRef.revealPosition(at, false);
      editorRef.setSelections([{ anchor: at, head: at }]);
      editorRef.revealLineAtTop(item.line);
    }
    if (mode() !== "edit") {
      const target = (known ?? anchors(text, items)).find((a) => a.item === index);
      if (target) showBlock(target.block);
    }
  };
  props.bind(jump);

  const previewTexts = new Map<number, TextViewRef>();
  const previewHits = computed(() => {
    if (!findOpen() || mode() !== "preview" || !query()) return [];
    const hits: { part: number; range: { start: number; end: number } }[] = [];
    sections(session.content()).forEach((part, index) => {
      for (const range of findRanges(TextView.plainText(part.document), query(), caseSensitive())) hits.push({ part: index, range });
    });
    return hits;
  });

  const revealPreview = (index: number) => {
    const hit = previewHits()[index];
    if (!hit) return;
    previewTexts.get(hit.part)?.revealRange(hit.range);
  };

  const syncFind = (jump: boolean) => {
    if (!findOpen() || !query()) {
      found.set({ count: 0, current: null });
      if (mode() === "view") viewFind?.apply("", caseSensitive(), replacement(), false);
      return;
    }
    if (mode() === "edit") {
      if (jump) void selectSourceMatch();
      else found.set(sourceSearch);
      return;
    }
    if (mode() === "view") {
      const state = viewFind?.apply(query(), caseSensitive(), replacement(), jump);
      if (state) found.set(state);
      return;
    }
    const hits = previewHits();
    const current = hits.length ? Math.min(found().current ?? 0, hits.length - 1) : null;
    found.set({ count: hits.length, current });
    if (jump && current != null) revealPreview(current);
  };

  effect(() => {
    findOpen();
    mode();
    query();
    caseSensitive();
    untracked(() => syncFind(true));
  });
  effect(() => {
    session.content();
    if (!findOpen()) return;
    untracked(() => syncFind(false));
  });

  const selectSourceMatch = async () => {
    const editor = editorRef;
    const needle = query();
    if (!editor || !needle) return;
    const ranges = findRanges(session.content(), needle, caseSensitive());
    if (!ranges.length) {
      found.set({ count: 0, current: null });
      return;
    }
    const selections = await editor.selections();
    const primary = selections[selections.length - 1];
    const anchor = primary ? await editor.positionToOffset(primary.anchor) : 0;
    const head = primary ? await editor.positionToOffset(primary.head) : 0;
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);
    const exact = ranges.findIndex((range) => range.start === from && range.end === to);
    const ahead = ranges.findIndex((range) => range.start >= from);
    const index = exact >= 0 ? exact : ahead >= 0 ? ahead : 0;
    const range = ranges[index];
    const start = await editor.offsetToPosition(range.start);
    const end = await editor.offsetToPosition(range.end);
    editor.setSelections([{ anchor: start, head: end }]);
    editor.revealPosition(end, true);
    found.set({ count: ranges.length, current: index });
  };

  const stepFind = (delta: number) => {
    if (!found().count) return;
    if (mode() === "edit") {
      editorRef?.run(delta > 0 ? "findNext" : "findPrevious");
      found.set(sourceSearch);
      return;
    }
    if (mode() === "view") {
      const state = delta > 0 ? viewFind?.next() : viewFind?.prev();
      if (state) found.set(state);
      return;
    }
    const count = found().count;
    const current = ((found().current ?? 0) + delta + count) % count;
    found.set({ count, current });
    revealPreview(current);
  };

  const replaceOne = () => {
    if (mode() === "preview") {
      const current = found().current;
      if (current == null) return;
      const next = replaceRanges(session.content(), query(), replacement(), caseSensitive(), current);
      if (next.count && session.edit(next.text)) void session.flush();
      return;
    }
    if (mode() === "edit") {
      editorRef?.replace(replacement());
      return;
    }
    const state = viewFind?.replace(replacement());
    if (state) found.set(state);
  };

  const replaceEvery = () => {
    if (mode() === "preview") {
      const next = replaceRanges(session.content(), query(), replacement(), caseSensitive(), null);
      if (next.count && session.edit(next.text)) void session.flush();
      return;
    }
    if (mode() === "edit") {
      void editorRef?.replaceAll(replacement()).then(() => found.set(sourceSearch));
      return;
    }
    const state = viewFind?.replaceAll(replacement());
    if (state) found.set(state);
  };

  const closeFind = () => {
    findOpen.set(false);
    replaceOpen.set(false);
    query.set("");
    found.set({ count: 0, current: null });
    if (mode() === "view") viewFind?.clear();
  };

  const follow = (url: string) => {
    if (!url.startsWith("#")) {
      openUrl(url).catch(() => {});
      return;
    }
    const text = session.content();
    const list = anchors(text, vault.outline(text));
    const target = findAnchor(list, url);
    if (!target) return;
    if (target.item >= 0) jump(target.item, list);
    else showBlock(target.block);
  };

  const editor = () => (
    <Editor
      ref={(ref) => (editorRef = ref)}
      testID="editor"
      class="flex-1"
      value={session.content()}
      search={findOpen() && query() ? { query: query(), caseSensitive: caseSensitive() } : null}
      onSearchChange={(event) => {
        sourceSearch = { count: event.result.count, current: event.result.current ?? null };
        if (mode() === "edit") found.set(sourceSearch);
      }}
      language="markdown"
      fontFamily={appearance.editorFamily(look()) ?? "monospace"}
      fontSize={look().editor_size}
      lineHeight={appearance.editorLine(look())}
      softWrap={look().soft_wrap}
      lineNumbers={look().line_numbers}
      onChange={(e) => {
        if (!session.edit(e.value)) return;
        clearTimeout(timer);
        timer = setTimeout(() => void session.flush(), 700);
      }}
    />
  );
  const preview = () => {
    let last: Section[] = [];
    const parts = computed(() => (last = sections(session.content(), last)));
    const views = new Map<number, ViewRef>();
    let scroll: ScrollRef | undefined;
    let page: ViewRef | undefined;
    showBlock = async (block) => {
      const all = parts();
      let index = all.length - 1;
      while (index > 0 && all[index].start > block) index--;
      const [top, at] = await Promise.all([page?.measure(), views.get(index)?.measure()]);
      if (!top || !at) return;
      // Leaves the page's own top padding above the heading.
      const y = top.bounds.origin.y + at.pagePosition.y - top.pagePosition.y;
      scroll?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    };
    return (
      <View testID="preview-pane" class="flex-1" style={{ backgroundColor: chosen()?.bg }}>
        <PreviewTools session={session} paper={paper()} />
        <Scroll ref={(ref) => (scroll = ref)} testID="preview" class="flex-1">
          <View class="px-6 pt-3 pb-6 items-center">
            <View ref={(ref) => (page = ref)} testID="preview-page" class="w-full max-w-[720px]" selectable>
              <Each of={parts()} key="index">
                {(part, index) => {
                  const at = untracked(index);
                  cleanup(() => {
                    views.delete(at);
                    previewTexts.delete(at);
                  });
                  const shown = computed(() => {
                    const style = chosen();
                    return style ? recolor(part().document, style, scheme()) : part().document;
                  });
                  return (
                    <View ref={(ref) => views.set(at, ref)} style={{ marginTop: part().gap }}>
                      <TextView
                        ref={(ref) => previewTexts.set(at, ref)}
                        document={shown()}
                        styles={styles()}
                        selectable
                        searchMatches={previewHits().filter((hit) => hit.part === at).map((hit) => hit.range)}
                        currentSearchMatch={(() => {
                          const current = found().current;
                          if (current == null) return null;
                          const hit = previewHits()[current];
                          if (!hit || hit.part !== at) return null;
                          return previewHits().filter((item) => item.part === at).findIndex((item) => item.range.start === hit.range.start);
                        })()}
                        onLinkPress={(e) => follow(e.url)}
                        onTaskPress={(e) => {
                          const task = part().tasks + e.index;
                          if (session.edit(vault.toggleTask(session.content(), task, e.checked))) session.save();
                        }}
                      />
                    </View>
                  );
                }}
              </Each>
            </View>
          </View>
        </Scroll>
      </View>
    );
  };

  return (
    <View class="flex-1 min-w-0">
      <If when={findOpen()}>
        <FindBar
          query={query()}
          replacement={replacement()}
          replace={replaceOpen()}
          caseSensitive={caseSensitive()}
          count={found().count}
          current={found().current}
          canReplace={found().count > 0}
          onQuery={(value) => query.set(value)}
          onReplacement={(value) => replacement.set(value)}
          onCase={() => caseSensitive.update((on) => !on)}
          onNext={() => stepFind(1)}
          onPrev={() => stepFind(-1)}
          onReplace={replaceOne}
          onReplaceAll={replaceEvery}
          onToggleReplace={() => replaceOpen.update((open) => !open)}
          onClose={closeFind}
        />
      </If>
      <If when={mode() === "edit"}>{editor()}</If>
      <If when={mode() === "view"}>
        <NoteView
          session={session}
          look={look}
          bind={(to) => (jumpView = to)}
          bindFind={(find) => {
            viewFind = find ?? undefined;
            if (find && findOpen() && query()) found.set(find.apply(query(), caseSensitive(), replacement()));
          }}
        />
      </If>
      <If when={mode() === "preview"}>{preview()}</If>
    </View>
  );
}

const TITLES: Record<NameKind, Message> = { note: msg("新建笔记"), folder: msg("新建文件夹"), rename: msg("重命名") };

function NameDialog(props: { session: Session }) {
  const session = props.session;
  const close = () => session.nameOpen.set(false);
  const button = (label: string, press: () => unknown) => (
    <Button onPress={() => void press()} class="px-3 py-2 rounded-[8px] bg-primary">
      <Text class="text-[13px] text-primary-foreground">{label}</Text>
    </Button>
  );
  return (
    <Modal label={t("名称")} onClose={close} class="w-[360px] rounded-[12px] bg-popover text-popover-foreground p-5 gap-3">
      <Text>{t(TITLES[session.nameKind()])}</Text>
      <Input
        testID="name-input"
        value={session.nameDraft()}
        placeholder={t("名称")}
        autoFocus
        onChange={(e) => {
          session.nameDraft.set(e.value);
          session.nameError.set("");
        }}
        onSubmit={() => void session.submitName()}
        class="w-full p-2 rounded-[6px] border border-border"
      />
      <If when={session.nameError()}>
        <Text class="text-[12px] text-destructive">{session.nameError()}</Text>
      </If>
      <View class="flex-row justify-end gap-2">
        {button(t("取消"), close)}
        {button(t("确定"), () => session.submitName())}
      </View>
    </Modal>
  );
}

mount(App);
