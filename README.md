# Timemark

English | [简体中文](README.zh-CN.md) · [Website](https://timeroute.github.io/timemark/?lang=en)

Timemark is a local-first Markdown notes app for the desktop. Your notes stay plain `.md` files in a folder you choose, and you can back them up to any S3-compatible object storage.

The layout will feel familiar if you use Obsidian: a ribbon and file tree on the left, tabs with an editor and preview in the middle, and an outline on the right.

## Features

- **Local vault.** Open any folder as a vault. Timemark shows its `.md` and `.markdown` files and skips hidden entries.
- **Writing.** Edit, preview or split view. Changes are saved automatically.
- **Navigation.** Click an outline entry to jump to that heading. Links to `#anchors` inside a note work too.
- **Preview styles.** Default, Rice paper, Misty blue, Blush, Bamboo, Frost and Ink night.
- **Export.** Save the open note as Markdown, PDF or HTML.
- **Search.** Find text in file names and note contents across the vault.
- **Tabs and menus.** Scrollable tabs and context menus for tabs, files and folders.
- **Appearance.** Light, dark or system theme, accent color, interface and editor fonts, font size and line spacing.
- **S3 backup.** Back up a vault on demand, upload each note when it is saved, or restore from the bucket.
- **Languages.** English and Simplified Chinese. The system language is used by default.

## Getting started

Timemark is built with [NSH](https://nsh.dev) 0.11. NSH runs the app's TypeScript on QuickJS and draws the interface with the platform's native toolkit: GTK 4.14+ on Linux, AppKit on macOS and Win32 on Windows. You don't need Node.js or a Rust toolchain.

### 1. Install NSH

Linux and macOS:

```sh
curl -fsSL https://nsh.dev/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://nsh.dev/install.ps1 | iex
```

See the [NSH installation guide](https://nsh.dev/docs/installation) for platform requirements.

### 2. Run the app

```sh
git clone https://github.com/timeroute/timemark.git
cd timemark
nsh run
```

### 3. Package it

```sh
nsh package --target linux     # or macos, windows
```

Packages are written to `.nsh/out`. On Linux you can add `--format appimage`, `--format deb` or `--format rpm`. The app has been developed and tested on Linux.

## Usage

### Notes and vaults

On first launch Timemark creates a `vault` folder in its data directory and adds a welcome note. On Linux this is `~/.local/share/com.example.timemark/vault`. To use another folder, choose **Open vault** below the file list or **Settings › Vault › Choose folder**. An empty folder also gets a welcome note.

- Double-click the empty area of the file list to create a note at the top of the vault.
- Right-click a file or folder to rename, duplicate, copy its path, show it in the file manager, or delete it.
- Deleted files are removed permanently.

### Shortcuts

Use `Cmd` instead of `Ctrl` on macOS.

| Action | Shortcut |
| --- | --- |
| New note | `Ctrl+N` |
| Save | `Ctrl+S` |
| Open settings | `Ctrl+,` |
| Close a tab | Middle-click |
| Scroll through tabs | Mouse wheel over the tab bar |
| Close several tabs | Right-click a tab |

### Preview and export

- Check off task items directly in the preview.
- Change the preview style at the top right of the preview or in **Settings › Appearance › Preview style**.
- Use the export button at the top right of the preview. PDF and HTML keep the chosen style. With the Default style, PDF uses a white page.

The PDF is laid out on A4 pages, with selectable text, bookmarks for headings and clickable web links. Each page is drawn as an image under an invisible text layer, so text softens when zoomed in far. NSH can write at most 8 MiB to one file. For a very long or image-heavy note, export HTML and print it to PDF from a browser.

In the preview and in PDF, images load from full URLs such as `https://`, `file://` and `data:`. Math is shown as TeX source in exports.

### Language

**Settings › General › Interface language** offers System, 简体中文 and English. System picks the first of your preferred languages that Timemark supports, and English if there is none. Switching applies immediately. Existing notes, including the welcome note, keep their content.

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

## Development

```sh
nsh run                       # run with hot reload
nsh check                     # type check
nsh test                      # run all tests headless
nsh test --filter "export"    # run matching tests
```

Tests use temporary vaults and mocked S3 responses.

```text
App.tsx               Main window, file tree, tabs, editor and preview
App.test.tsx          Interface tests
nsh.json              App manifest, window and permissions
theme.json            Base colors
src/
  session.ts          Open vault, tabs and file actions
  vault.ts            File operations, settings storage, search and outline
  s3.ts               S3 client with Signature V4
  preferences.tsx     Settings window
  appearance.ts       Theme, accent colors and fonts
  fonts.ts            Installed fonts
  paper.ts            Preview styles and code coloring
  preview.tsx         Style picker and export menu
  anchors.ts          Outline and anchor navigation
  export.ts           Export flow
  pdf.ts, html.ts     PDF and HTML generation
  i18n.ts             Language selection
  messages.ts         Interface text in Chinese and English
  icons.tsx           Icons and icon buttons
website/              Static website
scripts/              Screenshot tooling for the website
```

### Adding text

Add each new interface string to `EN` in `src/messages.ts`, with the Chinese text as the key and the English as the value, and show it with `t("…")`. Use `{0}`, `{1}` for arguments, and `one|many` in English to pick a form by the first argument. For strings held in constants, mark them with `msg("…")` and translate them where they are displayed. `nsh check` fails if a translation is missing.

### Website

The site in `website/` is plain HTML, CSS and JavaScript with no build step. Preview it with `python3 -m http.server -d website`. Pushes to `main` that change it deploy to GitHub Pages. To retake the screenshots on Linux, install [Pillow](https://pillow.readthedocs.io), edit the sample notes in `scripts/demo.ts` if needed, and run `python3 scripts/screenshots.py`.

## Acknowledgements

- [NSH](https://github.com/longbridge/nsh) provides the runtime and native interface (Apache-2.0).
- [Lucide](https://lucide.dev) provides the icons (ISC and MIT). The license texts are in `src/icons.tsx`.
