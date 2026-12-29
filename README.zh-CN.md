# <img src="assets/icon.svg" width="40" alt=""> 时光笔记 Timemark

[官网](https://timeroute.github.io/timemark/?lang=zh) · [下载](https://github.com/timeroute/timemark/releases/latest) · [English](README.md)

[![Release](https://img.shields.io/github/v/release/timeroute/timemark)](https://github.com/timeroute/timemark/releases/latest) [![Build](https://github.com/timeroute/timemark/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/timeroute/timemark/actions/workflows/release.yml)

时光笔记（Timemark）是一款本地优先的 Markdown 笔记软件，支持 macOS、Windows 和 Linux。笔记以普通 `.md` 文件保存在你选择的文件夹里，也可以备份到兼容 S3 协议的对象存储。

界面布局接近 Obsidian：左侧是功能条和文件树，中间是标签页和当前笔记，右侧是大纲。

<img src="website/shots/zh/workspace.webp" alt="时光笔记正在编辑一篇 Markdown 笔记" width="860">

## 功能

- **文件归你所有**：任意文件夹都可以作为仓库。时光笔记显示其中的 `.md` 和 `.markdown` 文件，并跳过隐藏项。
- **顺手的写作体验**：打开笔记先进入视图，直接写作；也可以切换到源码或预览，修改会自动保存。
- **快速查找与切换**：在整个仓库的文件名和正文中搜索；标签页可以横向滚动；标签页、文件和文件夹都有右键菜单。
- **按喜好阅读**：七种预览风格，大纲可点击跳转，支持笔记内的 `#锚点` 链接。
- **方便分享**：把笔记导出为 Markdown、PDF 或 HTML。
- **异地备份**：手动备份整个仓库到 S3，或在保存时自动上传，也能从存储桶恢复。
- **个性化**：自定义主题、强调色、字体和排版，界面支持简体中文和 English。

### 写作与跳转

- 双击文件列表空白处，在仓库根目录新建笔记。
- 右键文件或文件夹，可以重命名、创建副本、复制路径、在文件管理器中显示或删除。删除的文件会被永久移除。
- 点击大纲条目，会跳到对应标题。
- 用查找和替换在当前笔记里定位文字，并替换一处或全部匹配。
- 在视图里输入 `/` 可以插入标题、列表、表格或分隔线，选中文字后可以设置格式。
- 按住 `Ctrl` 点击链接即可打开。macOS 上按住 `Cmd`。
- 可以在视图或预览中直接勾选任务。
- 每条搜索结果都标出匹配位置，点击即可打开笔记。

<img src="website/shots/zh/search.webp" alt="侧栏中的搜索结果" width="860">

### 预览与导出

在视图或预览的右上角，或“设置 › 外观 › 预览风格”中选择风格：默认、宣纸、远山蓝、粉黛、竹影、霜白、墨夜。

<img src="website/shots/zh/style-xuan.webp" alt="宣纸预览风格" width="560">

导出按钮在风格选择旁边。PDF 和 HTML 会沿用所选风格；使用“默认”风格时，PDF 为白底。

PDF 按 A4 排版，文字可以选中，并带有章节书签和可点击的网页链接。每页先绘制成图片，再覆盖一层不可见的文字，所以放大较多时文字会变模糊。NSH 单个文件最多写入 8 MiB，篇幅很长或图片很多的笔记可以先导出 HTML，再用浏览器打印为 PDF。

预览和 PDF 可以加载 `https://`、`file://`、`data:` 等完整地址的图片。导出文件中的数学公式显示为 TeX 源码。

### 外观

在“设置 › 外观”中选择浅色、深色或跟随系统的主题，并设置强调色。界面字体和编辑器字体可以分别从本机已安装的字体中挑选，字号、行距、行号和自动换行也都能调整。

<img src="website/shots/zh/appearance.webp" alt="外观设置" width="560">

### 语言

“设置 › 通用 › 界面语言”提供“跟随系统”“简体中文”和“English”。“跟随系统”会选用系统首选语言列表中第一个受支持的语言，都不支持时使用英文。切换立即生效，已有笔记（包括欢迎笔记）的内容保持不变。

## 安装

[下载最新版本](https://github.com/timeroute/timemark/releases/latest)。每个系统都提供 `x86_64` 和 `arm64` 两种安装包。

| 系统 | 要求 | 安装包 |
| --- | --- | --- |
| macOS | macOS 14 及以上 | `.dmg`。Apple 芯片选 `arm64`，Intel 芯片选 `x86_64` |
| Windows | Windows 10 1809 及以上 | `-setup.exe` 安装程序，或免安装的 `.zip` |
| Linux | glibc 2.39+ 和 GTK 4.14+，如 Ubuntu 24.04、Debian 13、Fedora 40 | `.deb`、`.rpm` 或 `.tar.gz` |

安装包没有开发者证书签名，首次打开时系统可能会提示风险。

- **macOS**：把应用拖入“应用程序”。如果被系统阻止，在“系统设置 › 隐私与安全性”中点击“仍要打开”，或运行 `xattr -dr com.apple.quarantine /Applications/Timemark.app`。
- **Windows**：出现 SmartScreen 提示时，点击“更多信息 › 仍要运行”。安装不需要管理员权限。
- **Linux**：用 `sudo apt install ./<文件>.deb` 或 `sudo dnf install ./<文件>.rpm` 安装。使用压缩包时，系统需装有 GTK 4，解压后运行 `Timemark/Timemark`。

## 使用说明

### 首次启动

首次启动时，时光笔记会创建一个 `vault` 文件夹，并生成一篇欢迎笔记。要换用其他文件夹，点击文件列表下方的“打开仓库”，或进入“设置 › 仓库 › 选择文件夹”。打开空文件夹时同样会生成欢迎笔记。

默认仓库和设置保存在应用数据目录中：

- macOS：`~/Library/Application Support/com.example.timemark`
- Windows：`%APPDATA%\com.example.timemark`
- Linux：`~/.local/share/com.example.timemark`

### 快捷键

macOS 上把 `Ctrl` 换成 `Cmd`。替换在 macOS 上是 `Cmd+Option+F`。

| 操作 | 快捷方式 |
| --- | --- |
| 新建笔记 | `Ctrl+N` |
| 保存 | `Ctrl+S` |
| 查找 | `Ctrl+F` |
| 替换 | `Ctrl+H`（macOS 上为 `Cmd+Option+F`） |
| 打开设置 | `Ctrl+,` |
| 关闭标签页 | 鼠标中键点击 |
| 滚动标签页 | 在标签栏上滚动鼠标滚轮 |
| 批量关闭标签页 | 右键点击标签页 |

## S3 备份

打开“设置 › 仓库”，填写 S3 存储信息，点击“测试连接”，确认后点击“保存设置”。AWS S3、MinIO、Cloudflare R2 等支持 AWS Signature Version 4 的服务一般都可以使用。

| 配置项 | 说明 |
| --- | --- |
| Endpoint | 包含 `https://` 或 `http://` 的服务地址，例如 `https://s3.amazonaws.com`、`http://127.0.0.1:9000`。 |
| Bucket | 已经创建好的存储桶。 |
| Region | 留空时使用 `us-east-1`。 |
| Access Key、Secret Key | 具备列出、读取和写入对象权限的密钥。 |
| 前缀 | 可选，相当于存储桶内的目录。填 `notes` 时，`work/plan.md` 会存为 `notes/work/plan.md`。 |
| User-Agent | 可选，留空使用默认值。 |
| 路径风格访问 | 开启时使用 `endpoint/bucket/key`，多数自建服务需要开启；关闭时使用 `bucket.endpoint/key`。 |
| 保存后自动上传 | 每次保存笔记时上传该笔记。 |

- **备份到 S3**：上传仓库中的全部 Markdown 文件。
- **从 S3 恢复**：把前缀下的所有对象下载到当前仓库，覆盖同名的本地文件。
- 左侧功能条的“存档”面板会列出远端对象。

这里提供的是备份功能。在本地删除或重命名笔记后，远端的旧对象仍然保留，同一篇笔记在两端的冲突也不会合并。

### 排查 401 错误

部分服务会把 AccessKey 与创建时选择的客户端绑定，例如中国科技云数据胶囊（`https://s3.cstcloud.cn`）。请在 User-Agent 中包含对应的客户端名称，如 `Obsidian`、`S3Drive`、`S3Browser`、`Rclone` 或 `Cherry Studio`。同时请确认系统时间准确。

## 隐私与权限

- 设置（包括 S3 的 Secret Key）以未加密的形式保存在本机应用存储中，即数据目录下的 `storage.json`。建议使用仅限备份存储桶的密钥。
- 应用只在访问 S3 和加载笔记中的远程图片时联网。
- 由于仓库位置和 S3 端点在运行时由用户选择，`nsh.json` 授予了整个文件系统的读写权限和任意主机的访问权限。在 Linux 上还会调用 `fc-list` 列出已安装字体。

## 限制

NSH 的文件接口单次写入不超过 8 MiB，读取不超过 64 MiB，单个目录不超过 10000 项。笔记需要使用 UTF-8 编码。搜索最多返回 200 条结果。

## 从源码构建

时光笔记基于 [NSH](https://nsh.dev) 0.11 构建。NSH 用 QuickJS 执行 TypeScript 编译后的代码，并用各平台的原生界面工具包绘制：Linux 为 GTK 4.14 及以上，macOS 为 AppKit，Windows 为 Win32。开发和运行都不需要 Node.js 或 Rust 工具链。各平台的环境要求见 [NSH 安装指南](https://nsh.dev/docs/installation)。

```sh
curl -fsSL https://nsh.dev/install.sh | sh   # Windows PowerShell 中使用 irm https://nsh.dev/install.ps1 | iex
git clone https://github.com/timeroute/timemark.git
cd timemark
nsh run                                      # 运行并支持热重载
```

### 打包

请在目标系统上打包，结果输出到 `.nsh/out`。

```sh
nsh package --target linux --format deb      # 也可以用 --format rpm
nsh package --target macos --sign -          # 临时签名的 .app；加 --arch 可指定处理器架构
nsh package --target windows                 # 安装了 Inno Setup 6 时还会生成 -setup.exe
```

`scripts/package.sh <linux|macos|windows> <x86_64|arm64>` 会在 `dist/` 中生成与 CI 相同的安装包。

## 开发

```sh
nsh check                     # 类型检查
nsh test                      # 以无头模式运行全部测试
nsh test --filter "export"    # 只运行名称匹配的测试
```

测试使用临时仓库和模拟的 S3 响应。

```text
App.tsx               主窗口、文件树、标签页和当前笔记
App.test.tsx          界面测试
nsh.json              应用清单、窗口和权限
theme.json            基础配色
assets/               应用图标和第三方许可证
src/
  session.ts          当前仓库、标签页和文件操作
  vault.ts            文件读写、设置存储、搜索和大纲
  s3.ts               支持 Signature V4 的 S3 客户端
  preferences.tsx     设置窗口
  appearance.ts       主题、强调色和字体
  fonts.ts            已安装字体
  paper.ts            预览风格和代码着色
  view.tsx            所见即所得的视图
  find.ts             查找和替换的匹配范围
  findbar.tsx         查找和替换栏
  preview.tsx         风格选择和导出菜单
  anchors.ts          大纲与锚点跳转
  export.ts           导出流程
  pdf.ts, html.ts     PDF 和 HTML 生成
  i18n.ts             语言选择
  messages.ts         中英文界面文本
  icons.tsx           图标和图标按钮
website/              静态官网
scripts/              打包和截图脚本
.github/              CI 工作流和发布说明
```

### 发布版本

推送到 `main` 或提交 PR 时，`.github/workflows/release.yml` 会运行测试，并构建全部六种平台组合的安装包。发布新版本时，修改 `nsh.json` 中的 `version`，可按需在 `.github/release-notes/<版本号>.md` 中写发布说明，提交后推送同名标签：

```sh
git tag 0.2.0
git push origin 0.2.0
```

发布完成后官网会自动重新部署，下载按钮随即指向新版本的安装包。

### 添加界面文本

在 `src/messages.ts` 的 `EN` 中登记新文本，以中文为键、英文为值，再用 `t("…")` 显示。参数写作 `{0}`、`{1}`；英文可以用 `单数|复数` 的形式，按第一个参数选择。放在常量里的文本先用 `msg("…")` 标记，到显示时再翻译。缺少译文时 `nsh check` 会报错。

### 官网

官网位于 `website/`，由原生 HTML、CSS 和 JavaScript 组成，无需构建。本地可以用 `python3 -m http.server -d website` 预览。相关改动推送到 `main` 后会自动部署到 GitHub Pages。如需在 Linux 上重新截图，先安装 [Pillow](https://pillow.readthedocs.io)，按需修改 `scripts/demo.ts` 中的示例笔记，再运行 `python3 scripts/screenshots.py`。

## 致谢

- [NSH](https://github.com/longbridge/nsh) 提供运行时和原生界面（Apache-2.0）。
- [Lucide](https://lucide.dev) 提供图标（ISC 和 MIT），许可证全文见 `src/icons.tsx`。
