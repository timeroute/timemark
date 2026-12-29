// Takes the screenshots shown on the website. Run through `scripts/screenshots.py`.
import fs from "fs/promises";
import { type App, open, test } from "nsh/test";
import { dirname } from "path";
import { EN } from "../src/messages";
import { DEMO } from "./demo";

const ROOT = "/tmp/timemark-shots";
const STYLES = ["default", "xuan", "yuanshan", "fendai", "zhuying", "shuang", "moye"];

for (const lang of ["en", "zh"] as const) {
  test(`screenshots ${lang}`, async () => {
    const demo = DEMO[lang];
    const L = demo.labels;
    const say = (text: keyof typeof EN) => (lang === "en" ? (EN[text] as string) : text);
    const vault = `${ROOT}/${lang}/Notes`;
    const out = `${ROOT}/${lang}/png`;
    for (const [path, text] of Object.entries(demo.files)) {
      await fs.mkdir(dirname(`${vault}/${path}`), { recursive: true });
      await fs.writeFile(`${vault}/${path}`, text);
    }
    await fs.mkdir(out, { recursive: true });

    const s3 = {
      endpoint: "https://s3.example.com",
      region: "us-east-1",
      bucket: "my-notes",
      access_key: "EXAMPLE-KEY",
      secret_key: "example-secret",
      prefix: "timemark",
      path_style: true,
    };
    const objects = Object.entries(demo.files).map(([path, text], i) => {
      const size = text.length * (lang === "zh" ? 2 : 1) + 380 + i * 57;
      return `<Contents><Key>timemark/${path}</Key><Size>${size}</Size></Contents>`;
    });

    const start = async (look: object, sidebar = 230): Promise<App> => {
      const app = await open("../App.tsx", {
        width: 1200,
        height: 760,
        storage: {
          "timemark.vault": vault,
          "timemark.last-note": demo.second,
          "timemark.settings": JSON.stringify({ s3, auto_upload: true, sidebar_width: sidebar, language: lang, look }),
        },
        network: {
          "GET https://s3.example.com/my-notes?*": { body: `<ListBucketResult>${objects.join("")}</ListBucketResult>` },
        },
      });
      await app.waitFor("id:files-area");
      const [folder, file] = demo.main.replace(".md", "").split("/");
      await app.press(`role:treeitem[${folder}]`);
      await app.waitFor(`role:treeitem[${file}]`);
      await app.press(`role:treeitem[${file}]`);
      await app.waitFor(`id:tab:${demo.main}`);
      return app;
    };
    // `rest` is where the pointer waits, away from tooltips.
    const shoot = async (app: App, name: string, rest = "id:files-area") => {
      if (rest) await app.hover(rest);
      await app.wait(700);
      await app.screenshot(`${out}/${name}.png`);
    };
    const preview = async (app: App) => {
      await app.press("id:mode-menu");
      await app.waitFor("id:mode:preview");
      await app.press("id:mode:preview");
    };

    let app = await start({ scheme: "dark" });
    await app.press(`label:${L.outline}`);
    await shoot(app, "workspace");
    await app.press(`label:${L.outline}`);
    await preview(app);
    await app.press("id:export-menu");
    await app.waitFor(`text:${say("导出为 {0}").replace("{0}", "PDF")}`);
    await shoot(app, "export", "");
    await app.keyboard.press("escape");

    await app.press(`label:${L.search}`);
    await app.type("id:search-input", demo.search);
    await app.wait(400);
    await shoot(app, "search", "id:preview");
    app.dispose();

    app = await start({ scheme: "dark" }, 340);
    await preview(app);
    await app.press(`label:${L.archive}`);
    await app.wait(600);
    await shoot(app, "archive", "id:preview");

    await app.press(`label:${L.settings}`);
    await shoot(app, "general", "");
    await app.press(`role:button[${L.appearance}]`);
    await shoot(app, "appearance", "");
    await app.press(`role:button[${L.vault}]`);
    await app.scroll("id:s3-Bucket", 600);
    await app.press(`label:${say("测试连接")}`);
    await app.wait(400);
    await shoot(app, "vault", `text:${say("S3 存储")}`);
    app.dispose();

    app = await start({ scheme: "light" });
    await app.press(`label:${L.outline}`);
    await shoot(app, "light");
    await preview(app);
    for (const style of STYLES) {
      await app.press("id:style-menu");
      await app.waitFor(`id:style:${style}`);
      await app.press(`id:style:${style}`);
      await shoot(app, `style-${style}`);
    }
    app.dispose();
  }, 180000);
}
