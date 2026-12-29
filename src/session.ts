// The open vault, its tabs, and the file operations done on them.
import { setLanguage, t } from "./i18n";
import { batch, Clipboard, computed, type ContextMenuEvent, signal } from "nsh";
import { AlertDialog, type TreeItem } from "nsh/base";
import { FileDialog, Menu, type MenuItem, openPath, revealPath } from "nsh/desktop";
import * as s3 from "./s3";
import * as vault from "./vault";
import { messageOf, type Settings } from "./vault";

export type NameKind = "note" | "folder" | "rename";

const SEPARATOR: MenuItem = { type: "separator" };

const action = (label: string, run: () => unknown, extra: { disabled?: boolean; destructive?: boolean } = {}): MenuItem => ({
  label,
  onSelect: () => void run(),
  ...extra,
});

export class Session {
  readonly vault;
  readonly settings;
  readonly look;
  readonly items = signal<TreeItem[]>([]);
  readonly expanded = signal<string[]>([]);
  readonly selected = signal<string | null>(null);
  readonly tabs = signal<string[]>([]);
  readonly active = signal<string | null>(null);
  readonly content = signal("");
  readonly dirty = signal(false);
  readonly status = signal(t("正在打开仓库…"));
  readonly nameOpen = signal(false);
  readonly nameKind = signal<NameKind>("note");
  readonly nameDraft = signal("");
  readonly nameError = signal("");
  private readonly folders = computed(() => vault.foldersIn(this.items()));
  /** The folder a new entry goes in, or the entry being renamed. */
  private nameTarget = "";
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly stored: vault.Stored) {
    setLanguage(stored.settings.language);
    this.vault = signal(stored.vault);
    this.settings = signal(stored.settings);
    this.look = computed(() => this.settings().look);
  }

  /** File operations run one after another, in the order they were asked. */
  private run(work: () => Promise<unknown>): Promise<void> {
    const next = this.queue.then(work).then(
      () => {},
      (error) => {
        console.error("timemark:", messageOf(error));
        this.status.set(messageOf(error));
      },
    );
    this.queue = next;
    return next;
  }

  private isDir(path: string) {
    return this.folders().has(path);
  }

  start() {
    return this.run(async () => {
      console.info("timemark: opening vault", this.vault());
      try {
        await vault.ensureVault(this.vault());
        console.info("timemark: vault ready", this.vault());
      } catch (error) {
        // A remembered folder that can no longer be reached.
        if (this.vault() === vault.defaultVault) throw error;
        this.vault.set(vault.defaultVault);
        await vault.ensureVault(vault.defaultVault);
        await this.scan();
        await this.loadFirst(messageOf(error));
        this.status.set(t("{0}，已改用默认仓库", messageOf(error)));
        return;
      }
      vault.saveVaultPath(this.vault());
      await this.scan();
      const last = this.stored.lastNote;
      if (last && (await this.isFile(last))) await this.load(last);
      else await this.loadFirst(t("仓库已就绪"));
    });
  }

  private async isFile(path: string) {
    try {
      return (await vault.kindOf(vault.resolve(this.vault(), path))) === "file";
    } catch {
      return false;
    }
  }

  /** Follows a file of the vault written from outside the editor. */
  refresh(root: string, absolute: string) {
    return this.run(async () => {
      if (root !== this.vault()) return;
      await this.scan();
      const current = this.active();
      if (current !== null && !this.dirty() && vault.resolve(root, current) === absolute) await this.load(current);
    });
  }

  private async scan() {
    this.items.set(await vault.scanTree(this.vault()));
  }

  private async loadFirst(fallback: string) {
    const [first] = vault.notesIn(this.items());
    if (first) await this.load(first);
    else this.status.set(fallback);
  }

  save() {
    return this.run(() => this.write());
  }

  /** Saves pending edits; false when that failed. */
  async flush() {
    await this.run(() => this.writeIfDirty());
    return !this.dirty();
  }

  private async writeIfDirty() {
    if (this.dirty()) await this.write();
  }

  private async write() {
    const path = this.active();
    if (path === null) return;
    const text = this.content();
    await vault.writeNote(this.vault(), path, text);
    if (this.content() === text) {
      batch(() => {
        this.dirty.set(false);
        this.status.set(t("已保存 {0}", path));
      });
    }
    vault.saveLastNote(path);
    const { auto_upload, s3: config } = this.settings();
    if (auto_upload && s3.ready(config)) {
      s3.putObject(config, s3.objectKey(config.prefix, path), text).then(
        () => this.status.set(t("已保存并上传 {0}", path)),
        (error) => this.status.set(messageOf(error)),
      );
    }
  }

  edit(text: string) {
    if (text === this.content()) return false;
    batch(() => {
      this.content.set(text);
      this.dirty.set(true);
      this.status.set(t("未保存"));
    });
    return true;
  }

  /** Expands the folders above `path` and selects it. */
  private select(path: string) {
    batch(() => {
      this.selected.set(path);
      const parts = path.split("/").slice(0, -1);
      const above = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
      const missing = above.filter((id) => !this.expanded().includes(id));
      if (missing.length) this.expanded.set([...this.expanded(), ...missing]);
    });
  }

  openNote(path: string) {
    return this.run(() => this.load(path));
  }

  private async load(path: string) {
    await this.writeIfDirty();
    if (this.isDir(path)) {
      this.select(path);
      return;
    }
    const text = await vault.readNote(this.vault(), path);
    // Something typed while this note was being read.
    await this.writeIfDirty();
    batch(() => {
      this.content.set(text);
      this.dirty.set(false);
      this.active.set(path);
      this.select(path);
      if (!this.tabs().includes(path)) this.tabs.set([...this.tabs(), path]);
      this.status.set(path);
    });
    vault.saveLastNote(path);
  }

  private clearEditor() {
    batch(() => {
      this.active.set(null);
      this.content.set("");
      this.dirty.set(false);
    });
    vault.saveLastNote(null);
  }

  closeTab(path: string) {
    return this.closeTabs([path]);
  }

  /** Closes tabs; losing the active one shows `keep`, else a neighbor. */
  closeTabs(paths: string[], keep?: string) {
    return this.run(async () => {
      const before = this.tabs();
      const current = this.active();
      const after = before.filter((tab) => !paths.includes(tab));
      if (current === null || !paths.includes(current)) {
        this.tabs.set(after);
        return;
      }
      await this.writeIfDirty();
      const at = before.indexOf(current);
      const next = keep ?? [...before.slice(at), ...before.slice(0, at).reverse()].find((tab) => after.includes(tab));
      // Load first, so a failure leaves the tabs as they were.
      if (next !== undefined) await this.load(next);
      this.tabs.set(after);
      if (next === undefined) await this.loadRemaining();
    });
  }

  tabMenu(path: string, event: ContextMenuEvent, showFiles: () => void) {
    const tabs = this.tabs();
    const at = tabs.indexOf(path);
    if (at < 0) return;
    const absolute = vault.resolve(this.vault(), path);
    const closing = (label: string, paths: string[]) =>
      action(label, () => this.closeTabs(paths, path), { disabled: paths.length === 0 });
    Menu.popup(
      [
        action(t("关闭"), () => this.closeTab(path)),
        closing(t("关闭其他"), tabs.filter((tab) => tab !== path)),
        closing(t("关闭左侧"), tabs.slice(0, at)),
        closing(t("关闭右侧"), tabs.slice(at + 1)),
        action(t("关闭全部"), () => this.closeTabs(tabs)),
        SEPARATOR,
        action(t("保存"), () => this.save(), { disabled: this.active() !== path || !this.dirty() }),
        action(t("重命名"), () => this.rename(path)),
        action(t("在文件列表中定位"), () => {
          showFiles();
          this.select(path);
        }),
        SEPARATOR,
        this.copyItems(path, absolute),
        action(t("在文件管理器中显示"), () => this.reveal(absolute)),
        action(t("用默认应用打开"), () => this.openExternal(absolute)),
        SEPARATOR,
        action(t("删除"), () => this.delete(path), { destructive: true }),
      ],
      event.pagePosition,
    ).catch(() => {});
  }

  private copyItems(path: string, absolute: string): MenuItem {
    return {
      label: t("复制路径"),
      submenu: [action(t("相对路径"), () => this.copy(path)), action(t("绝对路径"), () => this.copy(absolute))],
    };
  }

  private async loadRemaining() {
    this.clearEditor();
    const next = this.tabs().at(-1);
    if (next !== undefined) await this.load(next);
    else this.selected.set(null);
  }

  async openVault() {
    try {
      const path = await FileDialog.openFolder({ buttonLabel: t("打开") });
      if (path) await this.switchVault(path);
    } catch (error) {
      this.status.set(messageOf(error));
    }
  }

  switchVault(path: string) {
    return this.run(async () => {
      await vault.ensureVault(path);
      await this.writeIfDirty();
      batch(() => {
        this.clearEditor();
        this.tabs.set([]);
        this.selected.set(null);
        this.expanded.set([]);
        this.items.set([]);
        this.vault.set(path);
      });
      vault.saveVaultPath(path);
      await this.scan();
      const opened = t("已打开 {0}", path);
      await this.loadFirst(opened);
      this.status.set(opened);
    });
  }

  /** Reloads what the editor shows after a restore overwrote the vault. */
  reload(root: string) {
    return this.run(async () => {
      if (root !== this.vault()) return;
      const current = this.active();
      this.clearEditor();
      await this.scan();
      if (current !== null) await this.load(current);
      else await this.loadFirst(t("仓库已就绪"));
    });
  }

  /** Changes the settings and stores them. */
  async updateSettings(change: Partial<Settings>) {
    const next = { ...this.settings(), ...change };
    this.settings.set(next);
    try {
      await vault.saveSettings(next);
      return true;
    } catch (error) {
      this.status.set(t("无法保存设置：{0}", messageOf(error)));
      return false;
    }
  }

  private askName(kind: NameKind, target: string, draft = "") {
    this.nameTarget = target;
    batch(() => {
      this.nameKind.set(kind);
      this.nameDraft.set(draft);
      this.nameError.set("");
      this.nameOpen.set(true);
    });
  }

  /** Asks for the name of a new entry beside the selection. */
  createHere(kind: NameKind) {
    const path = this.selected();
    this.askName(kind, path === null ? "" : vault.parentFolder(path, this.isDir(path)));
  }

  /** Makes an untitled note at the top of the vault and opens it. */
  quickNote() {
    return this.run(async () => {
      const path = await vault.createNote(this.vault(), "", await vault.uniqueNoteName(this.vault(), ""));
      await this.scan();
      await this.load(path);
    });
  }

  rename(path: string) {
    this.askName("rename", path, vault.displayName(vault.baseName(path)));
  }

  submitName() {
    return this.run(async () => {
      if (!this.nameOpen()) return;
      const root = this.vault();
      const target = this.nameTarget;
      const draft = this.nameDraft();
      const kind = this.nameKind();
      let path: string;
      try {
        if (kind === "note") {
          const name = draft.trim() ? draft : await vault.uniqueNoteName(root, target);
          path = await vault.createNote(root, target, name);
        } else if (kind === "folder") {
          path = await vault.createFolder(root, target, draft);
        } else {
          await this.writeIfDirty();
          path = await vault.renameEntry(root, target, draft);
          this.followRename(target, path);
          this.status.set(t("已重命名为 {0}", path));
        }
      } catch (error) {
        this.nameError.set(messageOf(error));
        return;
      }
      this.nameOpen.set(false);
      await this.scan();
      if (kind === "rename") this.select(path);
      else await this.load(path);
    });
  }

  private followRename(from: string, to: string) {
    const follow = (path: string) => vault.movedPath(path, from, to);
    batch(() => {
      this.tabs.update((tabs) => tabs.map(follow));
      this.expanded.update((open) => open.map(follow));
      const current = this.active();
      if (current !== null) {
        this.active.set(follow(current));
        vault.saveLastNote(follow(current));
      }
    });
  }

  private duplicate(path: string) {
    return this.run(async () => {
      await this.writeIfDirty();
      const copy = await vault.duplicateNote(this.vault(), path);
      await this.scan();
      await this.load(copy);
    });
  }

  async delete(path: string) {
    const root = this.vault();
    const answer = await AlertDialog.show({
      title: t("删除"),
      description: this.isDir(path) ? t("确定删除文件夹 {0} 及其中的全部内容？", path) : t("确定删除 {0}？", path),
      actions: [
        { id: "cancel", label: t("取消"), role: "cancel" },
        { id: "delete", label: t("删除"), role: "destructive" },
      ],
    }).catch(() => null);
    if (answer?.action !== "delete") return;
    await this.run(async () => {
      if (this.vault() !== root) return;
      await vault.deleteEntry(root, path);
      const gone = (other: string | null) => other !== null && vault.isWithin(other, path);
      batch(() => {
        this.tabs.update((tabs) => tabs.filter((tab) => !gone(tab)));
        this.expanded.update((open) => open.filter((id) => !gone(id)));
        if (gone(this.selected())) this.selected.set(null);
      });
      if (gone(this.active())) await this.loadRemaining();
      await this.scan();
      this.status.set(t("已删除 {0}", path));
    });
  }

  async copy(text: string) {
    try {
      await Clipboard.writeText(text);
      this.status.set(t("已复制 {0}", text));
    } catch (error) {
      this.status.set(t("无法复制：{0}", messageOf(error)));
    }
  }

  private async reveal(path: string) {
    await revealPath(path).catch((error) => this.status.set(t("无法打开文件管理器：{0}", messageOf(error))));
  }

  async openExternal(path: string) {
    if (!(await this.flush())) return;
    await openPath(path).catch((error) => this.status.set(t("无法打开：{0}", messageOf(error))));
  }

  private createItems(folder: string) {
    return [action(t("新建笔记"), () => this.askName("note", folder)), action(t("新建文件夹"), () => this.askName("folder", folder))];
  }

  /** The menu of a file or folder in the tree. */
  entryMenu(path: string, event: ContextMenuEvent) {
    const absolute = vault.resolve(this.vault(), path);
    const folder = this.isDir(path);
    this.selected.set(path);
    Menu.popup(
      [
        !folder && action(t("打开"), () => this.openNote(path)),
        ...this.createItems(vault.parentFolder(path, folder)),
        SEPARATOR,
        action(t("重命名"), () => this.rename(path)),
        !folder && action(t("创建副本"), () => this.duplicate(path)),
        this.copyItems(path, absolute),
        SEPARATOR,
        action(t("在文件管理器中显示"), () => this.reveal(absolute)),
        !folder && action(t("用默认应用打开"), () => this.openExternal(absolute)),
        SEPARATOR,
        action(t("删除"), () => this.delete(path), { destructive: true }),
      ],
      event.pagePosition,
    ).catch(() => {});
  }

  /** The menu of the empty space; from the keyboard, the selected entry's. */
  blankMenu(event: ContextMenuEvent) {
    const path = this.selected();
    if (event.pointerType == null && path !== null) {
      this.entryMenu(path, event);
      return;
    }
    Menu.popup(
      [
        ...this.createItems(""),
        SEPARATOR,
        action(t("全部折叠"), () => this.expanded.set([]), { disabled: this.expanded().length === 0 }),
        action(t("刷新"), () =>
          this.run(async () => {
            await this.scan();
            this.status.set(t("文件列表已刷新"));
          }),
        ),
        SEPARATOR,
        action(t("在文件管理器中打开仓库"), () => this.openExternal(this.vault())),
      ],
      event.pagePosition,
    ).catch(() => {});
  }
}

export async function backupVault(root: string, config: s3.S3Config) {
  const files = await vault.collectMarkdown(root);
  for (const file of files) {
    await s3.putObject(config, s3.objectKey(config.prefix, file), await vault.readNote(root, file));
  }
  return files.length;
}

export async function restoreVault(root: string, config: s3.S3Config) {
  let count = 0;
  for (const { key } of await s3.listObjects(config)) {
    const relative = s3.relativeFromKey(config.prefix, key);
    if (relative === null) continue;
    await vault.writeNote(root, relative, await s3.getObject(config, key));
    count++;
  }
  return count;
}
