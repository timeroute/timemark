// Language switching, screenshot pickers and the zoom view.
const ZH = {
  navFeatures: "功能",
  navStyles: "风格",
  navBackup: "备份",
  navStart: "开始使用",
  eyebrow: "桌面端 Markdown 笔记软件",
  title: "把笔记留在自己的硬盘上",
  lead: "Timemark 可以把任意 Markdown 文件夹当作仓库。一边写一边预览，需要时再备份到兼容 S3 的对象存储。",
  ctaStart: "开始使用",
  ctaCode: "在 GitHub 上查看",
  dark: "深色",
  light: "浅色",
  t1h: "普通的文件",
  t1p: "每篇笔记都是你所选文件夹里的一个 <code>.md</code> 文件，用其他工具也能打开。",
  t2h: "原生界面",
  t2p: "基于 NSH 构建，由各平台自己的界面工具包绘制。",
  t3h: "自动保存",
  t3p: "停止输入片刻后，修改就会写入磁盘。",
  f1h: "在整个仓库里找到那一行",
  f1p: "同时搜索文件名和正文。每条结果都标出所在位置，点一下就能打开对应的笔记。",
  sTitle: "七种阅读风格",
  sLead: "在页面右上角切换预览风格。导出的 PDF 和 HTML 也会沿用同一种风格。",
  stDefault: "默认",
  stXuan: "宣纸",
  stYuanshan: "远山蓝",
  stFendai: "粉黛",
  stZhuying: "竹影",
  stShuang: "霜白",
  stMoye: "墨夜",
  f2h: "用对方需要的格式分享",
  f2p: "笔记可以导出为 Markdown、PDF 或 HTML。PDF 中的文字能够选中，并保留章节书签和可点击的链接。",
  f2q: "点击页面旁的大纲，直接跳到任意标题。",
  bTitle: "备份到自己掌控的存储",
  bLead: "连接 AWS S3、MinIO、Cloudflare R2 或其他兼容 S3 的服务。可以手动上传，也可以每次保存时自动上传，需要时随时恢复。",
  bSetup: "配置",
  bArchive: "远端对象",
  f3h: "调成顺手的样子",
  f3p: "选择主题和强调色，为界面和编辑器分别设置字体。字号、行距、行号和自动换行都能调整。",
  f4h: "中文和 English 随心切换",
  f4p: "Timemark 默认跟随系统语言，也可以手动选择，切换后立即生效。",
  gTitle: "开始使用",
  gLead: '先安装 NSH 命令行工具，再从源码运行 Timemark。Windows 用户请参阅<a href="https://github.com/timeroute/timemark/blob/main/README.zh-CN.md#快速开始">完整说明</a>。',
  copy: "复制",
  copied: "已复制",
  copyFailed: "请手动复制",
  issues: "问题反馈",
  built: "基于 NSH 构建",
  themeGroup: "主题",
  styleGroup: "预览风格",
  backupGroup: "备份界面",
  zoomGroup: "放大的截图",
  close: "关闭",
  enlarge: "放大截图：",
  pageTitle: "Timemark · 本地优先的 Markdown 笔记",
  "alt-workspace": "Timemark 分栏视图，Markdown 编辑器与预览并排显示",
  "alt-light": "Timemark 分栏视图，Markdown 编辑器与预览并排显示",
  "alt-search": "侧栏中列出的搜索结果",
  "alt-style": "以所选预览风格显示的笔记",
  "alt-export": "预览页面上方展开的导出菜单",
  "alt-vault": "S3 备份设置",
  "alt-archive": "侧栏中列出的远端对象",
  "alt-appearance": "外观设置，包含主题、强调色和预览风格",
  "alt-general": "语言设置和快捷键",
};

const EN = {
  copied: "Copied",
  enlarge: "Enlarge screenshot: ",
  copyFailed: "Copy manually",
  pageTitle: document.title,
  "alt-archive": "Remote objects listed in the sidebar",
  "alt-light": "Timemark in split view in the light theme",
};

const SIZES = { vault: [800, 600] };
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const read = () => { try { return localStorage.getItem("lang"); } catch { return null; } };
const save = (v) => { try { localStorage.setItem("lang", v); } catch {} };
const valid = (v) => (v === "en" || v === "zh" ? v : null);

function preferred() {
  for (const tag of navigator.languages || [navigator.language]) {
    const primary = valid(tag.toLowerCase().split("-")[0]);
    if (primary) return primary;
  }
  return "en";
}

let lang = valid(new URLSearchParams(location.search).get("lang")) || valid(read()) || preferred();
const word = (key) => (lang === "zh" ? ZH : EN)[key];
const altKey = (name) => `alt-${name.startsWith("style-") ? "style" : name}`;
const src = (name) => `shots/${lang}/${name}.webp`;

for (const el of $$("[data-t]")) EN[el.dataset.t] = el.innerHTML;
for (const el of $$("[data-l]")) EN[el.dataset.l] = el.getAttribute("aria-label");
for (const img of $$("[data-shot]")) EN[altKey(img.dataset.shot)] = img.alt;

function show(img, name) {
  img.dataset.shot = name;
  if (img.closest("#backup")) [img.width, img.height] = SIZES[name] || [1200, 760];
  img.src = src(name);
  img.alt = word(altKey(name));
  img.parentElement.setAttribute("aria-label", word("enlarge") + img.alt);
}

function apply(next) {
  lang = next;
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = word("pageTitle");
  for (const el of $$("[data-t]")) el.innerHTML = word(el.dataset.t);
  for (const el of $$("[data-l]")) el.setAttribute("aria-label", word(el.dataset.l));
  for (const img of $$("[data-shot]")) show(img, img.dataset.shot);
  const toggle = $("#lang");
  toggle.textContent = lang === "zh" ? "English" : "中文";
  toggle.lang = lang === "zh" ? "en" : "zh-CN";
}

$("#lang").addEventListener("click", () => {
  apply(lang === "zh" ? "en" : "zh");
  save(lang);
  const url = new URL(location.href);
  url.searchParams.set("lang", lang);
  history.replaceState(null, "", url);
});

for (const group of $$("[data-group]")) {
  const img = $("img[data-shot]", group.nextElementSibling);
  const buttons = $$("button", group);
  group.addEventListener("pointerenter", () => {
    for (const b of buttons) new Image().src = src(b.dataset.pick);
  });
  for (const b of buttons) {
    b.addEventListener("click", () => {
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === b));
      show(img, b.dataset.pick);
    });
  }
}

const zoom = $("#zoom");
for (const shot of $$(".shot")) {
  shot.addEventListener("click", () => {
    const from = $("img", shot), to = $("img", zoom);
    to.src = from.src;
    to.alt = from.alt;
    zoom.showModal();
  });
}
zoom.addEventListener("click", () => zoom.close());

let timer;
$("#copy").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  try {
    await navigator.clipboard.writeText($("#cmd").textContent);
    button.textContent = word("copied");
  } catch {
    getSelection().selectAllChildren($("#cmd"));
    button.textContent = word("copyFailed");
  }
  clearTimeout(timer);
  timer = setTimeout(() => (button.textContent = word("copy")), 1800);
});

apply(lang);
