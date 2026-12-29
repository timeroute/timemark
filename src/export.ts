// Saves the open note as a Markdown, PDF or HTML file.
import { t } from "./i18n";
import fs from "fs/promises";
import { colorScheme, Image, signal } from "nsh";
import { AlertDialog, TextView } from "nsh/base";
import { FileDialog } from "nsh/desktop";
import { basename, dirname, join } from "path";
import { toHtml } from "./html";
import { paperFor } from "./paper";
import { type Images, imageSources, renderPdf } from "./pdf";
import type { Session } from "./session";
import * as vault from "./vault";

export type ExportFormat = "md" | "pdf" | "html";

export const FORMATS: { id: ExportFormat; name: string }[] = [
  { id: "md", name: "Markdown" },
  { id: "pdf", name: "PDF" },
  { id: "html", name: "HTML" },
];

export const exporting = signal(false);
let lastFolder: string | undefined;

async function loadImages(sources: Set<string>): Promise<Images> {
  const images: Images = new Map();
  await Promise.all(
    [...sources].map(async (src) => {
      let timer: number | undefined;
      try {
        const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), 10000)));
        const size = await Promise.race([Image.getSize(src), late]);
        if (size && size.width > 0 && size.height > 0) images.set(src, size);
      } catch {
        // Shown by its description.
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  return images;
}

const confirm = (description: string) =>
  AlertDialog.show({
    title: t("覆盖文件"),
    description,
    actions: [
      { id: "cancel", label: t("取消"), role: "cancel" },
      { id: "replace", label: t("覆盖"), role: "destructive" },
    ],
  }).then((answer) => answer?.action === "replace", () => false);

export async function exportNote(session: Session, format: ExportFormat) {
  if (session.active() === null || exporting()) return;
  const name = FORMATS.find((f) => f.id === format)!.name;
  exporting.set(true);
  try {
    if (!(await session.flush())) return;
    const path = session.active();
    if (path === null) return;
    const text = session.content();
    const look = session.look();
    const root = session.vault();
    const title = vault.displayName(vault.baseName(path));
    const source = vault.resolve(root, path);
    let target = await FileDialog.saveFile({
      title: t("导出为 {0}", name),
      buttonLabel: t("导出"),
      fileName: `${title}.${format}`,
      directory: lastFolder ?? null,
      filters: [{ name, extensions: format === "md" ? ["md", "markdown"] : [format] }],
    });
    if (!target) return;
    const named = format === "md" ? vault.isMarkdown(basename(target)) : target.toLowerCase().endsWith(`.${format}`);
    if (!named) {
      target += `.${format}`;
      // The dialog confirmed replacing only the name as typed.
      if ((await vault.kindOf(target)) && !(await confirm(t("{0} 已存在，要覆盖吗？", basename(target))))) return;
    }
    lastFolder = dirname(target);
    session.status.set(t("正在导出 {0}…", name));
    let data: string | Uint8Array = text;
    if (format !== "md") {
      const doc = TextView.parse(text);
      if (format === "html") data = toHtml(doc, title, look, paperFor(look, colorScheme()));
      else {
        // The default style prints on white paper whatever the app's scheme.
        const style = paperFor(look, "light");
        const images = await loadImages(imageSources(doc.blocks));
        const progress = (page: number, all: number) => session.status.set(t("正在导出 PDF（{0}/{1} 页）…", page, all));
        // `fs/promises` writes at most 8 MiB to a file.
        data = await renderPdf(doc, title, look, style, images, progress, 8 * 1024 * 1024);

      }
    }
    await fs.writeFile(target, data);
    if (format === "md") {
      const base = join(root, "x").slice(0, -1);
      const written = join(dirname(target), basename(target));
      if (written !== source && written.startsWith(base)) await session.refresh(root, written);
    }
    session.status.set(t("已导出到 {0}", target));
  } catch (error) {
    session.status.set(t("导出失败：{0}", vault.messageOf(error)));
  } finally {
    exporting.set(false);
  }
}
