# <img src="assets/icon.svg" width="40" alt=""> Timemark

[Website](https://timeroute.github.io/timemark/?lang=en) · [Download](https://github.com/timeroute/timemark/releases/latest) · [简体中文](README.zh-CN.md)

[![Release](https://img.shields.io/github/v/release/timeroute/timemark)](https://github.com/timeroute/timemark/releases/latest) [![Build](https://github.com/timeroute/timemark/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/timeroute/timemark/actions/workflows/release.yml)

Timemark is a local-first Markdown notes app for macOS, Windows and Linux. Your notes stay plain `.md` files in a folder you choose, and you can back them up to any S3-compatible object storage.

The layout will feel familiar if you use Obsidian: a ribbon and file tree on the left, tabs with the note in the middle, and an outline on the right.

<img src="website/shots/en/workspace.webp" alt="Timemark editing a Markdown note" width="860">

## Features

- **Your files stay yours.** Open any folder as a vault. Timemark shows its `.md` and `.markdown` files and skips hidden entries.
- **Write comfortably.** Notes open in the formatted view. Switch to the source or the preview when you want, with changes saved automatically.
- **Find and move around.** Search file names and contents across the vault, keep many notes in scrollable tabs, and use context menus on tabs, files and folders.
- **Read your way.** Seven preview styles, a clickable outline and working `#anchor` links.
- **Share easily.** Export a note as Markdown, PDF or HTML.
- **Keep a copy offsite.** Back up the vault to S3 on demand or on every save, and restore from the bucket.
- **Make it yours.** Theme, accent color, fonts, spacing, and an English or Simplified Chinese interface.

### Writing and navigation

- Double-click the empty area of the file list to create a note at the top of the vault.
- Right-click a file or folder to rename, duplicate, copy its path, show it in the file manager, or delete it. Deleted files are removed permanently.
- Click an outline entry to jump to that heading.
- Find and replace locates text in the open note and replaces one match or every match.
- In the view, type `/` to insert a heading, list, table or divider, and select text to format it.
- Hold `Ctrl` and click a link to open it. On macOS, hold `Cmd`.
- Check off task items in the view or the preview.
- Each search result shows where it matched. One click opens the note.

<img src="website/shots/en/search.webp" alt="Search results in the sidebar" width="860">

### Preview and export

Choose Default, Rice paper, Misty blue, Blush, Bamboo, Frost or Ink night at the top right of the view or the preview, or in **Settings › Appearance › Preview style**.

<img src="website/shots/en/style-xuan.webp" alt="The Rice paper preview style" width="560">

The export button sits next to the style picker. PDF and HTML keep the chosen style. With the Default style, PDF uses a white page.

The PDF is laid out on A4 pages, with selectable text, bookmarks for headings and clickable web links. Each page is drawn as an image under an invisible text layer, so text softens when zoomed in far. NSH can write at most 8 MiB to one file. For a very long or image-heavy note, export HTML and print it to PDF from a browser.

In the preview and in PDF, images load from full URLs such as `https://`, `file://` and `data:`. Math is shown as TeX source in exports.

### Appearance

In **Settings › Appearance**, pick a light, dark or system theme and an accent color. Set separate fonts for the interface and the editor, chosen from those installed on your computer. Font size, line spacing, line numbers and soft wrapping are adjustable too.

<img src="website/shots/en/appearance.webp" alt="Appearance settings" width="560">

### Language

**Settings › General › Interface language** offers System, 简体中文 and English. System picks the first of your preferred languages that Timemark supports, and English if there is none. Switching applies immediately. Existing notes, including the welcome note, keep their content.

## Installation

[Download the latest release](https://github.com/timeroute/timemark/releases/latest). Every system has builds for `x86_64` and `arm64`.

| System | Requires | Package |
| --- | --- | --- |
| macOS | macOS 14 or later | `.dmg`. Choose `arm64` for Apple silicon and `x86_64` for Intel. |
| Windows | Windows 10 1809 or later | `-setup.exe` installer, or `.zip` to run without installing |
| Linux | glibc 2.39+ and GTK 4.14+, as in Ubuntu 24.04, Debian 13 or Fedora 40 | `.deb`, `.rpm` or `.tar.gz` |

The packages have no developer certificate, so your system may warn the first time you open them.

- **macOS:** drag the app to Applications. If it is blocked, choose **Open Anyway** in **System Settings › Privacy & Security**, or run `xattr -dr com.apple.quarantine /Applications/Timemark.app`.
- **Windows:** if SmartScreen appears, choose **More info › Run anyway**. The installer needs no administrator rights.
- **Linux:** install with `sudo apt install ./<file>.deb` or `sudo dnf install ./<file>.rpm`. For the archive, unpack it and run `Timemark/Timemark` with GTK 4 installed.

## Usage

### First launch

Timemark creates a `vault` folder with a welcome note on first launch. To use another folder, choose **Open vault** below the file list or **Settings › Vault › Choose folder**. An empty folder also gets a welcome note.

The default vault and your settings live in the app's data directory:

- macOS: `~/Library/Application Support/com.example.timemark`
- Windows: `%APPDATA%\com.example.timemark`
- Linux: `~/.local/share/com.example.timemark`

### Shortcuts

Use `Cmd` instead of `Ctrl` on macOS. Replace is `Cmd+Option+F` there.

| Action | Shortcut |
| --- | --- |
| New note | `Ctrl+N` |
| Save | `Ctrl+S` |
| Find | `Ctrl+F` |
| Replace | `Ctrl+H` (`Cmd+Option+F` on macOS) |
| Open settings | `Ctrl+,` |
| Close a tab | Middle-click |
| Scroll through tabs | Mouse wheel over the tab bar |
| Close several tabs | Right-click a tab |

## S3 backup

Open **Settings › Vault**, fill in the S3 storage form, choose **Test connection**, then **Save settings**. AWS S3, MinIO, Cloudflare R2 and other services that accept AWS Signature Version 4 should work.

| Field | Description |
| --- | --- |
| Endpoint | Service URL including `https://` or `http://`, for example `https://s3.amazonaws.com` or `http://127.0.0.1:9000`. |
| Bucket | An existing bucket. |
| Region | Defaults to `us-east-1` when empty. |
| Access Key, Secret Key | Credentials that can list, read and write objects. |
| Prefix | Optional folder inside the bucket. With `notes`, `work/plan.md` is stored as `notes/work/plan.md`. |
| User-Agent | Optional. Leave empty to use the default. |
| Path-style access | On for `endpoint/bucket/key`, which most self-hosted services need. Off for `bucket.endpoint/key`. |
| Upload on save | Uploads a note each time it is saved. |

- **Back up to S3** uploads every Markdown file in the vault.
- **Restore from S3** downloads every object under the prefix into the vault and overwrites local files with the same name.
- The **Archive** panel in the ribbon lists the remote objects.

This is a backup, not a sync. Deleting or renaming a note locally doesn't remove the old object remotely, and conflicts aren't merged.

### Troubleshooting 401 errors

Some providers, such as CSTCloud Data Capsule (`https://s3.cstcloud.cn`), tie each access key to the client chosen when it was created. Set **User-Agent** to include that client's name, for example `Obsidian`, `S3Drive`, `S3Browser`, `Rclone` or `Cherry Studio`. Also check that your system clock is correct.

## Privacy and permissions

- Settings, including the S3 secret key, are kept unencrypted in the app's local storage (`storage.json` in the data directory). Use a key limited to the backup bucket.
- The network is used for S3 and for loading remote images in notes.
- Because you choose the vault location and S3 endpoint at runtime, `nsh.json` grants read and write access to the whole file system and access to any host. On Linux the app also runs `fc-list` to list installed fonts.

## Limitations

NSH's file API allows writes of up to 8 MiB, reads of up to 64 MiB and up to 10,000 entries in one directory. Notes must be UTF-8 encoded. Search returns at most 200 results.

## Building from source

Timemark is built with [NSH](https://nsh.dev) 0.11. NSH runs the app's TypeScript on QuickJS and draws the interface with the platform's native toolkit: GTK 4.14+ on Linux, AppKit on macOS and Win32 on Windows. You don't need Node.js or a Rust toolchain. See the [NSH installation guide](https://nsh.dev/docs/installation) for platform requirements.

```sh
curl -fsSL https://nsh.dev/install.sh | sh   # Windows PowerShell: irm https://nsh.dev/install.ps1 | iex
git clone https://github.com/timeroute/timemark.git
cd timemark
nsh run                                      # run with hot reload
```

### Packaging

Build on the system you are packaging for. Output goes to `.nsh/out`.

```sh
nsh package --target linux --format deb      # also --format rpm
nsh package --target macos --sign -          # ad hoc signed .app; add --arch for another processor
nsh package --target windows                 # also a -setup.exe when Inno Setup 6 is installed
```

`scripts/package.sh <linux|macos|windows> <x86_64|arm64>` builds the same set of packages as CI into `dist/`.

## Development

```sh
nsh check                     # type check
nsh test                      # run all tests headless
nsh test --filter "export"    # run matching tests
```

Tests use temporary vaults and mocked S3 responses.

```text
App.tsx               Main window, file tree, tabs and the open note
App.test.tsx          Interface tests
nsh.json              App manifest, window and permissions
theme.json            Base colors
assets/               App icons and third-party licenses
src/
  session.ts          Open vault, tabs and file actions
  vault.ts            File operations, settings storage, search and outline
  s3.ts               S3 client with Signature V4
  preferences.tsx     Settings window
  appearance.ts       Theme, accent colors and fonts
  fonts.ts            Installed fonts
  paper.ts            Preview styles and code coloring
  view.tsx            Formatted view
  find.ts             Find and replace ranges
  findbar.tsx         Find and replace bar
  preview.tsx         Style picker and export menu
  anchors.ts          Outline and anchor navigation
  export.ts           Export flow
  pdf.ts, html.ts     PDF and HTML generation
  i18n.ts             Language selection
  messages.ts         Interface text in Chinese and English
  icons.tsx           Icons and icon buttons
website/              Static website
scripts/              Packaging and screenshot scripts
.github/              CI workflows and release notes
```

### Releasing

`.github/workflows/release.yml` runs the tests and builds all six platform variants on pushes to `main` and on pull requests. To publish a version, set `version` in `nsh.json`, optionally write `.github/release-notes/<version>.md`, commit, and push a tag with the same number:

```sh
git tag 0.2.0
git push origin 0.2.0
```

Publishing a release redeploys the website, so its download buttons point at the new files.

### Adding text

Add each new interface string to `EN` in `src/messages.ts`, with the Chinese text as the key and the English as the value, and show it with `t("…")`. Use `{0}`, `{1}` for arguments, and `one|many` in English to pick a form by the first argument. For strings held in constants, mark them with `msg("…")` and translate them where they are displayed. `nsh check` fails if a translation is missing.

### Website

The site in `website/` is plain HTML, CSS and JavaScript with no build step. Preview it with `python3 -m http.server -d website`. Pushes to `main` that change it deploy to GitHub Pages. To retake the screenshots on Linux, install [Pillow](https://pillow.readthedocs.io), edit the sample notes in `scripts/demo.ts` if needed, and run `python3 scripts/screenshots.py`.

## Acknowledgements

- [NSH](https://github.com/longbridge/nsh) provides the runtime and native interface (Apache-2.0).
- [Lucide](https://lucide.dev) provides the icons (ISC and MIT). The license texts are in `src/icons.tsx`.
