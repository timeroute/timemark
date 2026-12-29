# Timemark

[English](README.md) | 简体中文 · [官网](https://timeroute.github.io/timemark/?lang=zh)

Timemark 是一款本地优先的桌面 Markdown 笔记软件。笔记以普通 `.md` 文件保存在你选择的文件夹里，也可以备份到兼容 S3 协议的对象存储。

界面布局接近 Obsidian：左侧是功能条和文件树，中间是标签页、编辑器和预览，右侧是大纲。

## 功能

- **本地仓库**：任意文件夹都可以作为仓库。Timemark 显示其中的 `.md` 和 `.markdown` 文件，并跳过隐藏项。
- **写作**：支持编辑、预览和分栏三种查看方式，修改会自动保存。
- **跳转**：点击大纲条目跳到对应标题，笔记内部的 `#锚点` 链接同样可用。
- **预览风格**：默认、宣纸、远山蓝、粉黛、竹影、霜白、墨夜。
- **导出**：把当前笔记保存为 Markdown、PDF 或 HTML。
- **搜索**：在整个仓库的文件名和正文中查找。
- **标签页与菜单**：标签页可以横向滚动，标签页、文件和文件夹都有右键菜单。
- **外观**：浅色、深色或跟随系统，可调整强调色、界面字体、编辑器字体、字号和行距。
- **S3 备份**：手动备份整个仓库、保存时自动上传，或从存储桶恢复。
- **语言**：简体中文和 English，默认跟随系统。

## 快速开始

Timemark 基于 [NSH](https://nsh.dev) 0.11 构建。NSH 用 QuickJS 执行 TypeScript 编译后的代码，并用各平台的原生界面工具包绘制：Linux 为 GTK 4.14 及以上，macOS 为 AppKit，Windows 为 Win32。开发和运行都不需要 Node.js 或 Rust 工具链。

### 1. 安装 NSH

Linux 和 macOS：

```sh
curl -fsSL https://nsh.dev/install.sh | sh
```

Windows（PowerShell）：

```powershell
irm https://nsh.dev/install.ps1 | iex
```

各平台的环境要求见 [NSH 安装指南](https://nsh.dev/docs/installation)。

### 2. 运行

```sh
git clone https://github.com/timeroute/timemark.git
cd timemark
nsh run
```

### 3. 打包

```sh
nsh package --target linux     # 也可以是 macos、windows
```

打包结果在 `.nsh/out` 中。Linux 上可以加 `--format appimage`、`--format deb` 或 `--format rpm`。目前主要在 Linux 上开发和测试。

## 使用说明

### 笔记与仓库

首次启动时，Timemark 会在应用数据目录下创建 `vault` 文件夹，并生成一篇欢迎笔记。Linux 上的位置是 `~/.local/share/com.example.timemark/vault`。要换用其他文件夹，点击文件列表下方的“打开仓库”，或进入“设置 › 仓库 › 选择文件夹”。打开空文件夹时同样会生成欢迎笔记。

- 双击文件列表空白处，在仓库根目录新建笔记。
- 右键文件或文件夹，可以重命名、创建副本、复制路径、在文件管理器中显示或删除。
- 删除的文件会被永久移除。

### 快捷键

macOS 上把 `Ctrl` 换成 `Cmd`。

| 操作 | 快捷方式 |
| --- | --- |
| 新建笔记 | `Ctrl+N` |
| 保存 | `Ctrl+S` |
| 打开设置 | `Ctrl+,` |
| 关闭标签页 | 鼠标中键点击 |
| 滚动标签页 | 在标签栏上滚动鼠标滚轮 |
| 批量关闭标签页 | 右键点击标签页 |

### 预览与导出

- 可以在预览中直接勾选任务。
- 在预览右上角或“设置 › 外观 › 预览风格”中切换风格。
- 用预览右上角的导出按钮导出。PDF 和 HTML 会沿用所选风格；使用“默认”风格时，PDF 为白底。

PDF 按 A4 排版，文字可以选中，并带有章节书签和可点击的网页链接。每页先绘制成图片，再覆盖一层不可见的文字，所以放大较多时文字会变模糊。NSH 单个文件最多写入 8 MiB，篇幅很长或图片很多的笔记可以先导出 HTML，再用浏览器打印为 PDF。

预览和 PDF 可以加载 `https://`、`file://`、`data:` 等完整地址的图片。导出文件中的数学公式显示为 TeX 源码。

### 语言

“设置 › 通用 › 界面语言”提供“跟随系统”“简体中文”和“English”。“跟随系统”会选用系统首选语言列表中第一个受支持的语言，都不支持时使用英文。切换立即生效，已有笔记（包括欢迎笔记）的内容保持不变。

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

## 开发

```sh
nsh run                       # 运行并支持热重载
nsh check                     # 类型检查
nsh test                      # 以无头模式运行全部测试
nsh test --filter "export"    # 只运行名称匹配的测试
```

测试使用临时仓库和模拟的 S3 响应。

```text
App.tsx               主窗口、文件树、标签页、编辑器和预览
App.test.tsx          界面测试
nsh.json              应用清单、窗口和权限
theme.json            基础配色
src/
  session.ts          当前仓库、标签页和文件操作
  vault.ts            文件读写、设置存储、搜索和大纲
  s3.ts               支持 Signature V4 的 S3 客户端
  preferences.tsx     设置窗口
  appearance.ts       主题、强调色和字体
  fonts.ts            已安装字体
  paper.ts            预览风格和代码着色
  preview.tsx         风格选择和导出菜单
  anchors.ts          大纲与锚点跳转
  export.ts           导出流程
  pdf.ts, html.ts     PDF 和 HTML 生成
  i18n.ts             语言选择
  messages.ts         中英文界面文本
  icons.tsx           图标和图标按钮
website/              静态官网
scripts/              官网截图工具
```

### 添加界面文本

在 `src/messages.ts` 的 `EN` 中登记新文本，以中文为键、英文为值，再用 `t("…")` 显示。参数写作 `{0}`、`{1}`；英文可以用 `单数|复数` 的形式，按第一个参数选择。放在常量里的文本先用 `msg("…")` 标记，到显示时再翻译。缺少译文时 `nsh check` 会报错。

### 官网

官网位于 `website/`，由原生 HTML、CSS 和 JavaScript 组成，无需构建。本地可以用 `python3 -m http.server -d website` 预览。相关改动推送到 `main` 后会自动部署到 GitHub Pages。如需在 Linux 上重新截图，先安装 [Pillow](https://pillow.readthedocs.io)，按需修改 `scripts/demo.ts` 中的示例笔记，再运行 `python3 scripts/screenshots.py`。

## 致谢

- [NSH](https://github.com/longbridge/nsh) 提供运行时和原生界面（Apache-2.0）。
- [Lucide](https://lucide.dev) 提供图标（ISC 和 MIT），许可证全文见 `src/icons.tsx`。
