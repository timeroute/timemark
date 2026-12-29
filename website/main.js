// Language switching, download links, screenshot pickers and the zoom view.
const ZH = {
  name: "时光笔记",
  navFeatures: "功能",
  navStyles: "风格",
  navBackup: "备份",
  navStart: "下载",
  eyebrow: "桌面端 Markdown 笔记软件",
  title: "把笔记留在自己的硬盘上",
  lead: "时光笔记可以把任意 Markdown 文件夹当作仓库。一边写一边预览，需要时再备份到兼容 S3 的对象存储。",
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
  f4p: "时光笔记默认跟随系统语言，也可以手动选择，切换后立即生效。",
  gTitle: "下载时光笔记",
  gLead: '三大桌面系统都提供 x86-64 和 ARM64 版本。详细步骤见<a href="https://github.com/timeroute/timemark/blob/main/README.zh-CN.md#安装">安装说明</a>。',
  gButton: "前往 GitHub 下载",
  dMac: "macOS 14 及以上。",
  dWin: "Windows 10 1809 及以上。",
  dLinux: "需要 GTK 4.14 及以上，例如 Ubuntu 24.04。",
  get: "下载",
  getFor: "下载 {0} 版",
  others: "其他平台和安装包",
  version: "最新版本 {0}",
  notes: "更新说明",
  sums: "SHA256 校验",
  "macos-arm64": "Apple 芯片",
  "macos-x86_64": "Intel 芯片",
  "fmt-.dmg": "DMG 安装包",
  "fmt--setup.exe": "安装程序",
  "fmt-.zip": "免安装版 .zip",
  gSource: '想自己编译？请参阅<a href="https://github.com/timeroute/timemark/blob/main/README.zh-CN.md#从源码构建">从源码构建</a>。',
  issues: "问题反馈",
  built: "基于 NSH 构建",
  themeGroup: "主题",
  styleGroup: "预览风格",
  backupGroup: "备份界面",
  zoomGroup: "放大的截图",
  close: "关闭",
  enlarge: "放大截图：",
  pageTitle: "时光笔记 · 本地优先的 Markdown 笔记",
  "alt-workspace": "时光笔记分栏视图，Markdown 编辑器与预览并排显示",
  "alt-light": "时光笔记分栏视图，Markdown 编辑器与预览并排显示",
  "alt-search": "侧栏中列出的搜索结果",
  "alt-style": "以所选预览风格显示的笔记",
  "alt-export": "预览页面上方展开的导出菜单",
  "alt-vault": "S3 备份设置",
  "alt-archive": "侧栏中列出的远端对象",
  "alt-appearance": "外观设置，包含主题、强调色和预览风格",
  "alt-general": "语言设置和快捷键",
};

const EN = {
  get: "Download",
  getFor: "Download for {0}",
  others: "Other platforms",
  version: "Latest version {0}",
  notes: "Release notes",
  sums: "SHA256 checksums",
  "macos-arm64": "Apple silicon",
  "macos-x86_64": "Intel",
  "fmt-.dmg": "DMG installer",
  "fmt--setup.exe": "Installer",
  "fmt-.zip": "Portable .zip",
  enlarge: "Enlarge screenshot: ",
  pageTitle: document.title,
  "alt-archive": "Remote objects listed in the sidebar",
  "alt-light": "时光笔记in split view in the light theme",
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
  renderDownloads();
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

// Downloads. `release.json` describes the latest GitHub release; the deploy writes it.
const SYSTEMS = {
  macos: { name: "macOS", archs: ["arm64", "x86_64"], formats: [".dmg"] },
  windows: { name: "Windows", archs: ["x86_64", "arm64"], formats: ["-setup.exe", ".zip"] },
  linux: { name: "Linux", archs: ["x86_64", "arm64"], formats: [".deb", ".rpm", ".tar.gz"] },
};
let release = null;
let device = null;

const fill = (key, v) => word(key).replace("{0}", v);
const archName = (os, arch) => word(`${os}-${arch}`) || (arch === "x86_64" ? "x86-64" : "ARM64");
const formatName = (f) => word(`fmt-${f}`) || f;
const DISTROS = { ".deb": " · Debian, Ubuntu", ".rpm": " · Fedora, openSUSE" };
const megabytes = (n) => `${Math.round(n / 1e6)} MB`;
function find(os, arch, format) {
  return release.assets.find((a) => a.name === `Timemark-${release.tag.replace(/^v/, "")}-${os}-${arch}${format}`);
}
function node(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}
const link = (text, href) => node("a", { textContent: text, href });

function guessArch(os, ua) {
  if (os !== "macos") return /aarch64|arm64|armv[78]/i.test(ua) ? "arm64" : "x86_64";
  // Every Mac browser claims Intel; the graphics chip tells some of them apart.
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    if (/intel|amd|radeon|nvidia/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) return "x86_64";
  } catch {}
  return "arm64";
}

async function detect() {
  const ua = navigator.userAgent, hints = navigator.userAgentData;
  if (hints?.mobile || /android|iphone|ipad|ipod|cros/i.test(ua)) return null;
  const os = /windows/i.test(ua) ? "windows" : /macintosh|mac os x/i.test(ua) ? "macos" : /linux|x11/i.test(ua) ? "linux" : null;
  // iPads present themselves as Macs.
  if (!os || (os === "macos" && navigator.maxTouchPoints > 1)) return null;
  let arch;
  try {
    const { architecture } = await hints.getHighEntropyValues(["architecture"]);
    arch = { arm: "arm64", x86: "x86_64" }[architecture];
  } catch {}
  const formats = SYSTEMS[os].formats;
  const format = os === "linux" && /fedora|red hat|centos|suse|mageia/i.test(ua) ? ".rpm" : formats[0];
  return { os, arch: arch || guessArch(os, ua), format };
}

function renderDownloads() {
  const get = $("#get");
  get.textContent = word("get");
  get.setAttribute("href", "#download");
  if (!release) return;
  let any = false;
  for (const card of $$("[data-os]")) {
    const os = card.dataset.os, { archs, formats } = SYSTEMS[os];
    card.classList.toggle("current", device?.os === os);
    const groups = [];
    for (const arch of archs) {
      const rows = formats.filter((f) => find(os, arch, f)).map((f) => {
        const a = find(os, arch, f);
        const row = link("", a.url);
        const label = formatName(f) + (DISTROS[f] || "");
        row.setAttribute("aria-label", `${SYSTEMS[os].name} ${archName(os, arch)} ${label}`);
        row.append(node("span", { textContent: label }), node("small", { textContent: megabytes(a.size) }));
        return row;
      });
      if (rows.length) groups.push(node("h4", { textContent: archName(os, arch) }), ...rows);
    }
    $(".packages", card).replaceChildren(...groups);
    any ||= groups.length > 0;
  }
  $("#fallback").hidden = any;
  const info = [`${fill("version", release.tag)} · `, link(word("notes"), release.url)];
  const sums = release.assets.find((a) => a.name === "SHA256SUMS");
  if (sums) info.push(" · ", link(word("sums"), sums.url));
  $("#version").replaceChildren(...info);
  $("#version").hidden = false;

  const meta = $("#get-meta");
  const pick = device && [device.format, ...SYSTEMS[device.os].formats].find((f) => find(device.os, device.arch, f));
  meta.hidden = !pick;
  if (!pick) return;
  const a = find(device.os, device.arch, pick);
  get.textContent = fill("getFor", SYSTEMS[device.os].name);
  get.href = a.url;
  meta.replaceChildren(`${release.tag} · ${archName(device.os, device.arch)} · ${formatName(pick)} · ${megabytes(a.size)}`, link(word("others"), "#download"));
}

Promise.all([fetch("release.json").then((r) => (r.ok ? r.json() : null)), detect()])
  .then(([r, d]) => { release = r; device = d; renderDownloads(); })
  .catch(() => {});

apply(lang);
