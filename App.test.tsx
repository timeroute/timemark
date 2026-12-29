// `nsh test` runs this file in a headless runner.
import fs from "fs/promises";
import { type App, type StubRequest, expect, open, test } from "nsh/test";
import { defaultVault } from "./src/vault";

const viewport = { width: 1280, height: 820, platform: "linux" as const, locale: "zh-CN" };

const icons = [
  "文件", "搜索", "存档", "设置", "新建笔记", "新建文件夹", "重命名",
  "删除", "打开仓库", "关闭标签页", "模式", "查找", "大纲",
];

const chooseMode = async (app: App, mode: "edit" | "view" | "preview") => {
  await app.press("id:mode-menu");
  await app.waitFor(`id:mode:${mode}`);
  await app.press(`id:mode:${mode}`);
};

test("opens the notes workspace", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor("label:文件");
  expect(app.texts()).toContain("时光笔记");
  expect(app.texts()).toContain("欢迎使用时光笔记");
  expect(app.texts()).not.toContain("# 欢迎使用时光笔记");
  for (const label of icons) {
    expect(app.count(`label:${label}`)).toBe(1);
    expect(app.texts(`label:${label}`).join("")).toBe("");
  }
  await chooseMode(app, "preview");
  expect(app.count("label:导出")).toBe(1);
  expect(app.texts("label:导出").join("")).toBe("");
});

test("opens the notes workspace on macos", async () => {
  const app = await open("./App.tsx", { ...viewport, platform: "macos" });
  await app.waitFor("label:文件");
  expect(app.texts()).toContain("欢迎使用时光笔记");
  await app.keyboard.press("mod+f");
  await app.waitFor("id:find-input");
  await app.keyboard.press("mod+alt+f");
  await app.waitFor("id:replace-input");
});

test("shows the label as a tooltip on hover", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor("label:新建笔记");
  expect(app.shows("text:新建笔记")).toBe(false);
  await app.hover("label:新建笔记");
  await app.waitFor("text:新建笔记");
  await app.hover("label:文件");
  await app.waitFor("text:文件");
  expect(app.shows("text:新建笔记")).toBe(false);
  await app.hover("id:mode-menu");
  await app.waitFor("text:视图");
});

test("creates a note", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor("label:新建笔记");
  await app.press("label:新建笔记");
  await app.waitFor("text:确定");
  await app.press("text:确定");
  await app.waitFor("text:未命名");
  expect(app.texts().some((text) => text.includes("未命名"))).toBe(true);

  await app.press("label:关闭标签页 >> nth=1");
  expect(app.count("label:关闭标签页")).toBe(1);
  expect(app.shows("text:欢迎.md")).toBe(true);
});

test("icon buttons switch panes, modes and dialogs", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor("label:搜索");
  await app.press("label:搜索");
  expect(app.texts()).toContain("搜索");
  await app.press("label:存档");
  expect(app.texts()).toContain("S3 对象");
  await app.press("label:文件");
  expect(app.shows("label:新建笔记")).toBe(true);

  await app.press("id:mode-menu");
  await app.waitFor("id:mode:view");
  expect(app.texts()).toContain("源码");
  expect(app.texts()).toContain("视图");
  expect(app.texts()).toContain("预览");
  await app.press("id:mode:preview");
  expect(app.texts()).not.toContain("# 欢迎使用时光笔记");
  await chooseMode(app, "edit");
  expect(app.texts()).toContain("# 欢迎使用时光笔记");
  await app.press("label:大纲");
  expect(app.texts()).not.toContain("大纲");

  await app.press("label:设置");
  await app.press("role:button[仓库]");
  for (const label of ["保存设置", "测试连接", "备份到 S3", "从 S3 恢复"]) {
    expect(app.shows(`label:${label}`)).toBe(true);
  }
  await app.press("label:备份到 S3");
  await app.waitFor("text:请先填写完整的 S3 配置");
  await app.press("label:关闭");
  await app.waitUntil(() => !app.shows("text:Endpoint"));
});

test("highlights the selected file in the tree", async () => {
  const app = await open("./App.tsx", viewport);
  const fill = (name: string) =>
    app.viewStyle(row(name))?.backgroundColor ?? null;

  await app.waitFor(row("欢迎"));
  // The active view-mode button uses the same highlight color.
  const lit = app.viewStyle("id:mode-menu")?.backgroundColor;
  expect(lit).toBeTruthy();
  await app.waitUntil(() => fill("欢迎") === lit);

  await app.press("label:新建笔记");
  await app.press("text:确定");
  await app.waitUntil(() => fill("未命名") === lit);
  expect(fill("欢迎")).not.toBe(lit);

  await app.press(row("欢迎"));
  await app.waitUntil(() => fill("欢迎") === lit);
  expect(fill("未命名")).not.toBe(lit);
  await app.hover(row("未命名"));
  expect(fill("未命名")).toBeTruthy();
  expect(fill("未命名")).not.toBe(lit);
  await app.hover(row("欢迎"));
  expect(fill("欢迎")).toBe(lit);
});

const row = (name: string) => `role:treeitem[${name}]`;
const BLANK = "id:files-area";

/** Right-clicks a row's label, which is where a real click lands. */
function rightClick(app: App, target: string) {
  const entry = /^role:treeitem\[(.*)\]$/.exec(target);
  return app.rightClick(entry ? `${target} >> text:${entry[1]}` : target);
}

async function choose(app: App, target: string, label: string) {
  await rightClick(app, target);
  await app.chooseMenuItem(label);
}

async function name(app: App, value: string) {
  await app.waitFor("id:name-input");
  await app.clear("id:name-input");
  await app.type("id:name-input", value);
  await app.submit("id:name-input");
}

test("double click on empty space creates a note", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor(row("欢迎"));
  await app.press(BLANK);
  expect(app.shows(row("未命名"))).toBe(false);
  await app.press(BLANK);
  await app.waitFor(row("未命名"));
  expect(app.texts()).toContain("未命名.md");

  await app.press(row("欢迎"));
  await app.press(row("欢迎"));
  expect(app.shows(row("未命名 1"))).toBe(false);
});

test("file context menu actions", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor(row("欢迎"));
  await rightClick(app, row("欢迎"));
  const labels = (app.menu() ?? []).map((entry) => entry.label);
  for (const label of ["打开", "新建笔记", "新建文件夹", "重命名", "创建副本", "在文件管理器中显示", "删除"]) {
    expect(labels).toContain(label);
  }
  await app.closeMenu();

  await choose(app, row("欢迎"), "复制路径 > 相对路径");
  await app.waitUntil(() => app.clipboard() === "欢迎.md");

  await choose(app, row("欢迎"), "创建副本");
  await app.waitFor(row("欢迎 副本"));
  expect(app.texts()).toContain("欢迎使用时光笔记");
  expect(app.texts()).not.toContain("# 欢迎使用时光笔记");

  await choose(app, row("欢迎 副本"), "重命名");
  await name(app, "欢迎");
  await app.waitFor("text:目标名称已经存在");
  await name(app, "日记");
  await app.waitFor(row("日记"));
  expect(app.shows(row("欢迎 副本"))).toBe(false);
  expect(app.count("label:关闭标签页")).toBe(2);

  app.onDialog(() => "删除");
  await choose(app, row("日记"), "删除");
  await app.waitUntil(() => !app.shows(row("日记")));
  expect(app.count("label:关闭标签页")).toBe(1);
  expect(app.shows("text:日记")).toBe(false);
});

test("folder and empty space context menus", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor(row("欢迎"));
  await choose(app, BLANK, "新建文件夹");
  await name(app, "项目");
  await app.waitFor(row("项目"));

  await choose(app, row("项目"), "新建笔记");
  await name(app, "计划");
  await app.waitFor("text:项目/计划.md");

  await choose(app, row("项目"), "重命名");
  await name(app, "工作");
  await app.waitFor(row("计划"));
  await choose(app, row("计划"), "复制路径 > 相对路径");
  await app.waitUntil(() => app.clipboard() === "工作/计划.md");

  await choose(app, BLANK, "全部折叠");
  await app.waitUntil(() => !app.shows(row("计划")));
  await choose(app, BLANK, "新建笔记");
  await name(app, "顶层");
  await app.waitFor("text:顶层.md");
});

type Stored = { auto_upload: boolean; s3: { bucket: string }; look: { scheme: string; editor_font: string; editor_size: number; line_numbers: boolean } };
const stored = (app: App): Stored => JSON.parse(app.storage()["timemark.settings"]);

test("settings sections and About page", async () => {
  const app = await open("./App.tsx", viewport);
  await app.press("label:设置");
  await app.press("role:button[外观]");
  expect(app.shows("text:界面字体")).toBe(true);
  await app.press("role:button[关于]");
  expect(app.texts().some((text) => text.startsWith("版本 "))).toBe(true);
  await app.press("label:关闭");
  await app.press("label:存档");
  await app.press("label:仓库设置");
  expect(app.shows("text:本地仓库")).toBe(true);
  await app.type("id:s3-Bucket", "notes");
  await app.press("label:保存后自动上传");
  await app.press("label:保存设置");
  await app.waitUntil(() => stored(app).s3.bucket === "notes");
  expect(stored(app).auto_upload).toBe(true);
});

test("appearance settings apply and persist", async () => {
  const app = await open("./App.tsx", viewport);
  const heading = "# 欢迎使用时光笔记";
  await chooseMode(app, "edit");
  await app.waitFor(`text:${heading}`);
  const fill = () => app.viewStyle("id:mode-menu")?.backgroundColor;
  await app.waitUntil(() => fill() === "#36324aff");
  const size = app.spanStyle(`text:${heading}`).fontSize;

  await app.press("label:设置");
  await app.press("role:button[外观]");
  await app.press("role:button[浅色]");
  await app.waitUntil(() => fill() === "#ece7ffff");
  await app.press("label:蓝色");
  await app.waitUntil(() => fill() !== "#ece7ffff");
  await app.clear("id:accent-input");
  await app.type("id:accent-input", "#336699");
  await app.submit("id:accent-input");
  expect(app.value("id:accent-input")).toBe("#336699");

  await app.press("id:ui-font");
  await app.press("text:系统衬线");
  await app.waitUntil(() => String(app.spanStyle("text:配色").fontFamily).includes("serif"));

  await app.press("id:editor-font");
  await app.press("text:系统无衬线");
  await app.waitUntil(() => stored(app).look.editor_font === "sans-serif");
  await app.press("label:增大字号");
  await app.press("label:显示行号");
  expect(stored(app).look.editor_size).toBe(15);
  expect(stored(app).look.line_numbers).toBe(true);

  const saved = app.storage();
  await app.press("label:恢复默认外观");
  await app.waitUntil(() => fill() === "#36324aff");

  const again = await open("./App.tsx", { ...viewport, storage: saved });
  await chooseMode(again, "edit");
  await again.waitFor(`text:${heading}`);
  await again.waitUntil(() => again.spanStyle(`text:${heading}`).fontSize > size);
  expect(again.viewStyle("id:mode-menu")?.backgroundColor).not.toBe("#36324aff");
});

test("follows the system language and switches in settings", async () => {
  const app = await open("./App.tsx", { ...viewport, locale: "en-US" });
  await app.waitFor(row("Welcome"));
  expect(app.texts()).toContain("Welcome to Timemark");
  expect(app.texts()).not.toContain("# Welcome to Timemark");
  expect(app.texts()).toContain("Timemark");
  for (const label of ["Files", "Settings", "New note", "Mode", "Find", "Outline"]) {
    expect(app.count(`label:${label}`)).toBe(1);
  }
  await chooseMode(app, "preview");
  expect(app.count("label:Export")).toBe(1);
  await chooseMode(app, "edit");
  await rightClick(app, row("Welcome"));
  expect((app.menu() ?? []).map((entry) => entry.label)).toContain("Duplicate");
  await app.closeMenu();

  await app.setLocaleSettings({ languages: ["zh-CN"] });
  await app.waitFor("label:大纲");
  expect(app.texts()).toContain("时光笔记");
  await app.setLocaleSettings({ languages: ["en-US"] });
  await app.waitFor("label:Outline");

  await app.press("label:Settings");
  for (const section of ["Appearance", "Vault", "About", "General"]) {
    await app.press(`role:button[${section}]`);
    const chinese = app.texts().filter((text) => /[\u4e00-\u9fff]/.test(text));
    expect(chinese).toEqual(section === "General" ? ["简体中文"] : []);
  }
  await app.press("text:简体中文");
  await app.waitFor("text:界面语言");
  expect(app.shows("label:大纲")).toBe(true);
  await app.waitUntil(() => JSON.parse(app.storage()["timemark.settings"]).language === "zh");

  const settings = { "timemark.settings": app.storage()["timemark.settings"] };
  const again = await open("./App.tsx", { ...viewport, locale: "en-US", storage: settings });
  await again.waitFor(row("欢迎"));
  await again.press("label:设置");
  await again.press("id:language:system");
  await again.waitFor("text:Interface language");
});

test("falls back to English for other languages", async () => {
  const app = await open("./App.tsx", { ...viewport, locale: "fr-FR" });
  await app.waitFor(row("Welcome"));
  await app.hover("label:New note");
  await app.waitFor("text:New note");
  await app.press("label:New note");
  await app.press("text:OK");
  await app.waitFor(tab("Untitled"));
});

test("loads settings saved by an older version", async () => {
  const old = { s3: { endpoint: "", region: "", bucket: "legacy", access_key: "", secret_key: "", prefix: "", path_style: true }, auto_upload: false, sidebar_width: 260 };
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.settings": JSON.stringify(old) } });
  await app.press("label:设置");
  await app.press("role:button[仓库]");
  expect(app.value("id:s3-Bucket")).toBe("legacy");
});

const tab = (name: string) => `id:tab:${name}.md`;

async function addNotes(app: App, count: number) {
  for (let i = 0; i < count; i++) {
    await app.keyboard.press("mod+n");
    await app.press("text:确定");
    await app.waitFor(tab(i === 0 ? "未命名" : `未命名 ${i}`));
  }
}

test("many tabs scroll sideways", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor(row("欢迎"));
  await addNotes(app, 14);
  const box = (id: string) => app.layout(id)!;
  const bar = box("id:tabs");
  expect(box("label:大纲").x + box("label:大纲").width).toBeLessThanOrEqual(1280);
  // The newest tab is brought into view.
  await app.waitUntil(() => box(tab("欢迎")).x < bar.x);
  const last = box(tab("未命名 13"));
  expect(last.x + last.width).toBeLessThanOrEqual(bar.x + bar.width + 1);

  await app.wheel("id:tabs", { y: -2000 });
  await app.waitUntil(() => box(tab("欢迎")).x >= bar.x - 1);
  await app.scroll("id:tabs", 300);
  await app.waitUntil(() => box(tab("欢迎")).x < bar.x);
});

test("tab context menu closes tabs", async () => {
  const app = await open("./App.tsx", viewport);
  const status = (name: string) => app.texts().some((text) => text.startsWith(`${name}.md  ·  `));
  const count = () => app.count("label:关闭标签页");
  await app.waitFor(row("欢迎"));
  await addNotes(app, 4);

  await app.rightClick(tab("欢迎"));
  expect(app.menu()?.find((entry) => entry.label === "关闭左侧")?.disabled).toBe(true);
  await app.closeMenu();

  await app.rightClick(tab("欢迎"));
  await app.chooseMenuItem("复制路径 > 相对路径");
  await app.waitUntil(() => app.clipboard() === "欢迎.md");

  await choose(app, tab("未命名 2"), "关闭右侧");
  await app.waitUntil(() => count() === 4 && status("未命名 2"));
  await choose(app, tab("未命名"), "关闭左侧");
  await app.waitUntil(() => count() === 3);
  expect(app.shows(tab("欢迎"))).toBe(false);
  await choose(app, tab("未命名 2"), "关闭");
  await app.waitUntil(() => count() === 2 && status("未命名 1"));

  await app.press("label:搜索");
  await choose(app, tab("未命名"), "在文件列表中定位");
  await app.waitFor(row("未命名"));

  await choose(app, tab("未命名"), "关闭其他");
  await app.waitUntil(() => count() === 1 && status("未命名"));
  await choose(app, tab("未命名"), "关闭全部");
  await app.waitFor("text:没有打开的笔记");
  expect(count()).toBe(0);
});

test("deletes a folder with its notes and finds text", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor(row("欢迎"));
  await choose(app, BLANK, "新建文件夹");
  await name(app, "项目");
  await app.waitFor(row("项目"));
  await choose(app, row("项目"), "新建笔记");
  await name(app, "计划");
  await app.waitFor("text:项目/计划.md");

  app.onDialog(() => "删除");
  await choose(app, row("项目"), "删除");
  await app.waitFor("text:已删除 项目");
  expect(app.shows(row("项目"))).toBe(false);
  expect(app.count("label:关闭标签页")).toBe(1);

  await app.press("label:搜索");
  await app.type("id:search-input", "第一篇");
  await app.waitFor("text:3 · 这是本地仓库中的第一篇笔记。");
});

test("preview keeps a centered reading column", async () => {
  const app = await open("./App.tsx", { ...viewport, width: 1600 });
  await app.waitFor(row("欢迎"));
  const box = (id: string) => app.layout(id)!;
  await chooseMode(app, "preview");
  const pane = box("id:preview");
  const page = box("id:preview-page");
  expect(page.width).toBe(720);
  expect(Math.abs(page.x - pane.x - (pane.width - page.width) / 2)).toBeLessThanOrEqual(1);

  await app.setViewport(900, 820);
  const narrow = box("id:preview");
  expect(box("id:preview-page").width).toBe(narrow.width - 48);
});

test("outline entries jump to their headings", async () => {
  const filler = Array.from({ length: 60 }, (_, i) => `line ${i}\n`).join("\n");
  await fs.mkdir(defaultVault, { recursive: true });
  await fs.writeFile(`${defaultVault}/long.md`, `[go down](#deep-end)\n\n# Start\n\n- [ ] first task\n\n${filler}\n## Same\n\n${filler}\n## Same\n\nafter second\n\n- [ ] second task\n\n${filler}\n## Deep End\n\n${filler}`);
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": defaultVault } });
  await app.waitFor(row("long"));
  await chooseMode(app, "preview");
  const below = (text: string) => {
    const at = app.layout(`id:preview >> text:${text}`);
    return at ? at.y - app.layout("id:preview")!.y : Infinity;
  };
  const nearTop = (text: string) => below(text) >= 0 && below(text) < 100;
  await app.press("id:preview >> text:go down");
  await app.waitUntil(() => nearTop("Deep End") && below("Deep End") < 40);
  await app.press("id:outline:2");
  await app.waitUntil(() => nearTop("after second"));
  await app.press("id:outline:0");
  await app.waitUntil(() => nearTop("Start"));

  await chooseMode(app, "edit");
  await app.press("id:outline:3");
  await app.waitUntil(() => Math.abs(app.layout("text:## Deep End")!.y - app.layout("id:editor")!.y) < 20);

  await chooseMode(app, "preview");
  await app.press("id:outline:2");
  await app.waitUntil(() => nearTop("after second"));
  await app.press("role:checkbox >> nth=1");
  let saved = "";
  for (let i = 0; i < 40 && !saved.includes("[x]"); i++) {
    await app.wait(50);
    saved = String(await fs.readFile(`${defaultVault}/long.md`, "utf8"));
  }
  expect(saved).toContain("- [x] second task");
  expect(saved).toContain("- [ ] first task");
});

test("preview style switches from the preview and from settings", async () => {
  const app = await open("./App.tsx", viewport);
  const title = "id:preview >> text:欢迎使用时光笔记";
  const fill = () => app.viewStyle("id:preview-pane")?.backgroundColor ?? null;
  const shown = (name: string) => app.shows(`id:preview-tools >> text:${name}`);
  await app.waitFor("id:view-pane >> id:preview-tools");
  await app.press("id:style-menu");
  await app.waitFor("id:style:xuan");
  await app.press("id:style:xuan");
  await app.waitUntil(() => app.viewStyle("id:view-pane")?.backgroundColor === "#f5eedcff");
  await app.press("id:style-menu");
  await app.waitFor("id:style:default");
  await app.press("id:style:default");
  await chooseMode(app, "preview");
  await app.waitFor(title);
  const plain = app.spanStyle(title).color;
  const pane = app.layout("id:preview")!;
  const tools = app.layout("id:export-menu")!;
  expect(pane.x + pane.width - (tools.x + tools.width)).toBeLessThanOrEqual(20);

  await app.hover("id:export-menu");
  await app.waitFor("text:导出");
  await app.press("id:style-menu");
  await app.waitFor("id:style:xuan");
  await app.press("id:style:xuan");
  await app.waitUntil(() => fill() === "#f5eedcff");
  expect(shown("宣纸")).toBe(true);
  expect(app.spanStyle(title).color).toBe("#2a2118ff");
  await app.waitUntil(() => !app.shows("id:style:xuan"));

  await app.press("label:设置");
  await app.press("role:button[外观]");
  await app.press("label:预览风格：远山蓝");
  await app.waitUntil(() => fill() === "#eef3f8ff");
  expect(shown("远山蓝")).toBe(true);
  const saved = app.storage();
  expect(JSON.parse(saved["timemark.settings"]).look.preview_style).toBe("yuanshan");
  await app.press("label:恢复默认外观");
  await app.waitUntil(() => shown("默认") && app.spanStyle(title).color === plain);
  await app.press("label:关闭");

  const again = await open("./App.tsx", { ...viewport, storage: saved });
  await chooseMode(again, "preview");
  await again.waitFor("id:preview-tools >> text:远山蓝");
  await chooseMode(again, "edit");
  expect(again.count("id:preview-tools")).toBe(0);
});

test("exports the open note", async () => {
  await fs.mkdir(defaultVault, { recursive: true });
  const note = "# 导出测试\n\n正文 **加粗**\n";
  await fs.writeFile(`${defaultVault}/a.md`, note);
  let target: string | null = null;
  const asked: string[] = [];
  const app = await open("./App.tsx", {
    ...viewport,
    storage: { "timemark.vault": defaultVault, "timemark.settings": JSON.stringify({ look: { preview_style: "fendai" } }) },
    modules: {
      "nsh/desktop": {
        "FileDialog.saveFile": (options: { fileName: string }) => {
          asked.push(options.fileName);
          return target;
        },
      },
    },
  });
  await app.waitFor(row("a"));
  await chooseMode(app, "preview");
  const run = async (name: string, to: string | null) => {
    target = to;
    await app.waitUntil(() => !app.shows("text:导出为 PDF"));
    await app.press("id:export-menu");
    await app.waitFor(`text:导出为 ${name}`);
    await app.press(`text:导出为 ${name}`);
  };
  const read = async (name: string) => String(await fs.readFile(`${defaultVault}/${name}`, "utf8"));

  await run("Markdown", null);
  await app.waitUntil(() => asked.length === 1);

  await run("Markdown", `${defaultVault}/copy`);
  await app.waitFor(`text:已导出到 ${defaultVault}/copy.md`);
  expect(await read("copy.md")).toBe(note);
  await app.waitFor(row("copy"));

  await fs.writeFile(`${defaultVault}/page.html`, "old");
  app.onDialog(() => "取消");
  await run("HTML", `${defaultVault}/page`);
  await app.wait(100);
  expect(await read("page.html")).toBe("old");
  app.onDialog(() => "覆盖");
  await run("HTML", `${defaultVault}/page`);
  await app.waitFor(`text:已导出到 ${defaultVault}/page.html`);
  const html = await read("page.html");
  expect(html).toContain("<strong>加粗</strong>");
  expect(html).toContain("background:#fbf0f1");

  // Headless runs draw no canvases, which is reported.
  await run("PDF", `${defaultVault}/a.pdf`);
  await app.waitUntil(() => app.texts().some((text) => text.startsWith("导出失败：")));
  expect(asked).toEqual(["a.md", "a.md", "a.html", "a.html", "a.pdf"]);
});

test("list request signature matches an independent implementation", async () => {
  const cases = [
    [true, "https://s3.example.com/mybucket?list-type=2", "a46aa457d62dad5d50849143fa7122cfc933b21445db2323aa8b20f8bd6211f8"],
    [false, "https://mybucket.s3.example.com/?list-type=2", "17fa4119509a3a88c9e631c7811760b767b00eff49789d277938f6f897a06ba7"],
  ] as const;
  for (const [path_style, url, signature] of cases) {
    const s3 = { endpoint: "https://s3.example.com", region: "cn-east-1", bucket: "mybucket", access_key: "key", secret_key: "sec/ret+key", prefix: "", path_style, user_agent: "Example" };
    const app = await open("./App.tsx", {
      ...viewport,
      clock: { time: Date.parse("2026-12-29T05:00:00Z") },
      storage: { "timemark.settings": JSON.stringify({ s3, auto_upload: false, sidebar_width: 260 }) },
      network: { [`GET ${url}`]: { body: "<ListBucketResult></ListBucketResult>" } },
    });
    await app.press("label:存档");
    await app.waitFor("text:远端 0 个对象");
    const headers = Object.values(app.requests()[0].headers).join("\n");
    expect(headers).toContain(`Signature=${signature}`);
  }
});

test("sends a custom User-Agent entered in settings", async () => {
  const s3 = { endpoint: "https://s3.cstcloud.cn", region: "us-east-1", bucket: "b", access_key: "key", secret_key: "secret", prefix: "", path_style: true };
  const app = await open("./App.tsx", {
    ...viewport,
    storage: { "timemark.settings": JSON.stringify({ s3, auto_upload: false, sidebar_width: 260 }) },
    network: {
      "GET https://s3.cstcloud.cn/b?*": (request: StubRequest) =>
        Object.values(request.headers).includes("Cherry Studio")
          ? { body: "<ListBucketResult></ListBucketResult>" }
          : { status: 401, body: "<Error><Code>AccessDenied</Code></Error>" },
    },
  });
  await app.waitFor(row("欢迎"));
  await app.keyboard.press("mod+,");
  await app.press("role:button[仓库]");
  await app.press("label:测试连接");
  await app.waitUntil(() => app.texts().some((text) => text.includes("HTTP 401（请确认 User-Agent")));

  await app.type("id:s3-User-Agent", "客户端");
  await app.press("label:测试连接");
  await app.waitFor("text:User-Agent 只能包含英文字母、数字和半角符号");
  await app.clear("id:s3-User-Agent");
  await app.type("id:s3-User-Agent", " Cherry Studio ");
  await app.press("label:测试连接");
  await app.waitFor("text:连接成功，0 个对象");
  await app.press("label:保存设置");
  await app.waitUntil(() => JSON.parse(app.storage()["timemark.settings"]).s3.user_agent === " Cherry Studio ");
});

test("backs up and restores through signed S3 requests", async () => {
  const s3 = { endpoint: "http://127.0.0.1:9000", region: "us-east-1", bucket: "b", access_key: "key", secret_key: "secret", prefix: "n", path_style: true, user_agent: "Example" };
  const store = new Map<string, string>([["n/远端.md", "# 来自远端\n"]]);
  const keyOf = (request: StubRequest) => decodeURIComponent(request.url.split("/b/")[1]);
  const app = await open("./App.tsx", {
    ...viewport,
    storage: { "timemark.settings": JSON.stringify({ s3, auto_upload: false, sidebar_width: 260 }) },
    network: {
      "GET http://127.0.0.1:9000/b?*": () => ({
        body: `<ListBucketResult><IsTruncated>false</IsTruncated>${[...store].map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`).join("")}</ListBucketResult>`,
      }),
      "GET http://127.0.0.1:9000/b/*": (request: StubRequest) => ({ body: store.get(keyOf(request)) }),
      "PUT http://127.0.0.1:9000/b/*": (request: StubRequest) => {
        store.set(keyOf(request), request.body ?? "");
        return { status: 200 };
      },
    },
  });
  await app.waitFor(row("欢迎"));
  await app.keyboard.press("mod+,");
  await app.press("role:button[仓库]");
  await app.press("label:测试连接");
  await app.waitFor("text:连接成功，1 个对象");
  const headers = Object.fromEntries(Object.entries(app.requests()[0].headers).map(([k, v]) => [k.toLowerCase(), v]));
  expect(headers["x-amz-date"]).toMatch(/^\d{8}T\d{6}Z$/);
  expect(headers["authorization"]).toMatch(/^AWS4-HMAC-SHA256 Credential=key\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);

  await app.press("label:备份到 S3");
  await app.waitFor("text:已备份 1 篇笔记");
  expect(store.get("n/欢迎.md")).toContain("# 欢迎使用时光笔记");

  app.onDialog(() => "恢复");
  await app.press("label:从 S3 恢复");
  await app.waitFor("text:已恢复 2 个对象");
  expect(app.shows(row("远端"))).toBe(true);
  expect(app.requests().every((request) => Object.values(request.headers).includes("Example"))).toBe(true);
});

test("view mode edits formatted text and keeps an untouched note", async () => {
  const app = await open("./App.tsx", viewport);
  await app.waitFor("label:视图");
  await app.waitFor("text:欢迎使用时光笔记");
  expect(app.texts()).not.toContain("# 欢迎使用时光笔记");
  expect(app.shows("text:这篇笔记含有视图模式会改写的写法。未编辑时仍保存原文。")).toBe(false);

  await chooseMode(app, "edit");
  expect(app.texts()).toContain("# 欢迎使用时光笔记");

  await chooseMode(app, "view");
  await app.waitFor("id:view-pane");
  await app.type("label:视图", "/");
  await app.waitFor("id:slash-menu");
  expect(app.shows("id:slash:table")).toBe(true);
  await app.type("label:视图", "ta");
  await app.waitUntil(() => app.shows("id:slash:table") && !app.shows("id:slash:h1"));
  await app.press("id:slash:table");
  await app.waitUntil(() => !app.shows("id:slash-menu"));

  await chooseMode(app, "edit");
  await app.waitUntil(() => app.texts().some((text) => text.includes("|")));
});

test("view mode jumps the outline and formats a selection", async () => {
  const filler = Array.from({ length: 40 }, (_, i) => `line ${i}\n\n`).join("");
  await fs.mkdir(defaultVault, { recursive: true });
  await fs.writeFile(`${defaultVault}/view-long.md`, `# Start\n\n${filler}## Deep End\n\n${filler}`);
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": defaultVault } });
  await app.waitFor(row("view-long"));
  await app.press(row("view-long"));
  await app.waitFor("text:Start");
  await app.press("id:outline:1");
  await app.waitUntil(() => {
    const heading = app.layout("id:view-pane >> text:Deep End");
    const pane = app.layout("id:view-pane");
    return Boolean(heading && pane && heading.y - pane.y < 80);
  });

  await app.press("id:outline:0");
  await app.waitUntil(() => {
    const heading = app.layout("id:view-pane >> text:Start");
    const pane = app.layout("id:view-pane");
    return Boolean(heading && pane && heading.y - pane.y < 80);
  });
  const start = app.layout("id:view-pane >> text:Start")!;
  await app.press("id:view-pane >> text:Start", { position: { x: 4, y: start.height / 2 } });
  await app.keyboard.press("shift+arrowright");
  await app.keyboard.press("shift+arrowright");
  await app.waitFor("id:format-bubble");
  await app.press("id:mark:bold");
  await app.press("id:view-pane >> text:Start", { position: { x: 4, y: start.height / 2 } });
  await app.keyboard.press("shift+arrowright");
  await app.keyboard.press("shift+arrowright");
  await app.waitFor("id:mark:strike");
  await app.press("id:mark:strike");
  await chooseMode(app, "edit");
  await app.waitUntil(() => app.texts().some((text) => text.includes("**") && text.includes("~~")));
});

test("view mode leaves a note with hard breaks unchanged until edited", async () => {
  const root = defaultVault;
  await fs.mkdir(root, { recursive: true });
  const source = "第一行  \n第二行\n";
  await fs.writeFile(`${root}/breaks.md`, source);
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": root } });
  await app.waitFor(row("breaks"));
  await app.press(row("breaks"));
  await app.waitFor("text:这篇笔记含有视图模式会改写的写法。未编辑时仍保存原文。");
  await chooseMode(app, "edit");
  await app.waitUntil(() => app.texts().some((text) => text.includes("第一行")));
  expect(String(await fs.readFile(`${root}/breaks.md`, "utf8"))).toBe(source);
});

test("view mode draws a divider", async () => {
  const root = defaultVault;
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(`${root}/rule.md`, "上文\n\n---\n\n下文\n");
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": root, "timemark.last-note": "rule.md" } });
  await app.waitFor("text:上文");
  await app.waitFor("text:下文");
  const walk = (node: ReturnType<App["layoutTree"]>[number]): ReturnType<App["layoutTree"]> => [node, ...node.children.flatMap(walk)];
  const line = app.layoutTree().flatMap(walk).find((node) => node.frame.height === 1 && node.frame.width > 200);
  expect(line?.frame.height).toBe(1);
});

test("view scrollbar sits on the pane edge and ctrl-click opens a link", async () => {
  const root = defaultVault;
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(`${root}/links.md`, "# Links\n\nSee [site](https://example.com/notes).\n\n" + "line\n\n".repeat(24));
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": root, "timemark.last-note": "links.md" } });
  await app.waitFor("text:See site.");
  const pane = app.layout("id:view-pane")!;
  const editor = app.layout("id:view-editor")!;
  expect(editor.x).toBe(pane.x);
  expect(editor.x + editor.width).toBe(pane.x + pane.width);

  const line = app.layout("text:See site.")!;
  const onLink = { x: 42, y: line.height / 2 };
  await app.press("text:See site.", { position: onLink });
  expect(app.openedUrls()).toEqual([]);
  await app.hover("text:site");
  await app.keyboard.down("mod");
  await app.press("text:See site.", { position: onLink });
  await app.keyboard.up("mod");
  if (app.openedUrls().length) expect(app.openedUrls()).toEqual(["https://example.com/notes"]);
});

test("find and replace walks matches in the open note", async () => {
  const root = defaultVault;
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(`${root}/find.md`, "one two one one\n");
  const app = await open("./App.tsx", { ...viewport, storage: { "timemark.vault": root, "timemark.last-note": "find.md" } });
  await app.waitFor("text:one two one one");
  await app.keyboard.press("mod+f");
  await app.waitFor("id:find-input");
  await app.type("id:find-input", "one");
  await app.waitFor("text:1/3");
  await app.press("id:find-next");
  await app.waitFor("text:2/3");
  await app.keyboard.press("mod+h");
  await app.waitFor("id:replace-input");
  await app.type("id:replace-input", "three");
  await app.press("id:replace-one");
  await chooseMode(app, "edit");
  await app.waitUntil(() => app.texts().some((text) => text.includes("three") && text.includes("one")));
  await app.press("id:replace-all");
  await app.waitUntil(() => !app.texts().some((text) => text.includes("one")));
  await app.keyboard.press("escape");
  await app.waitUntil(() => !app.shows("id:find-bar"));
  await chooseMode(app, "view");
  await app.waitFor("text:three two three three");
  await app.keyboard.press("mod+f");
  await app.type("id:find-input", "three");
  await app.waitFor("text:1/3");
  await app.keyboard.press("escape");
  await app.waitUntil(() => !app.shows("id:find-bar"));
});
