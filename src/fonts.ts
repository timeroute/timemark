// The font families installed on this machine.
import fs from "fs/promises";
import { homedir } from "os";
import { join } from "path";

export interface InstalledFont {
  family: string;
  monospaced: boolean;
}

let found: Promise<InstalledFont[]> | undefined;

export function installedFonts(): Promise<InstalledFont[]> {
  return (found ??= discover().then(tidy, () => []));
}

function tidy(fonts: InstalledFont[]): InstalledFont[] {
  const byName = new Map<string, InstalledFont>();
  for (const { family, monospaced } of fonts) {
    if (!family || family.startsWith(".") || /["'\\[\]]/.test(family)) continue;
    const known = byName.get(family);
    byName.set(family, { family, monospaced: known ? known.monospaced && monospaced : monospaced });
  }
  return [...byName.values()].sort((a, b) => {
    const [x, y] = [a.family.toLowerCase(), b.family.toLowerCase()];
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

async function discover(): Promise<InstalledFont[]> {
  if (process.platform === "linux") {
    try {
      // fontconfig's spacing 100 is monospaced.
      const out = await process.run("fc-list", ["--format", "%{family[0]}\t%{spacing}\n"], { timeoutMs: 10000 });
      if (out.code === 0) {
        return out.stdout.split("\n").map((line) => {
          const [family, spacing] = line.split("\t");
          return { family, monospaced: spacing === "100" };
        });
      }
    } catch {
      // No fontconfig: read the files themselves.
    }
  }
  const home = homedir();
  const dirs: Record<string, string[]> = {
    macos: ["/System/Library/Fonts", "/Library/Fonts", join(home, "Library/Fonts")],
    windows: ["C:\\Windows\\Fonts", join(home, "AppData/Local/Microsoft/Windows/Fonts")],
  };
  const roots = dirs[process.platform] ?? ["/usr/share/fonts", "/usr/local/share/fonts", join(home, ".local/share/fonts"), join(home, ".fonts")];
  const fonts: InstalledFont[] = [];
  for (const root of roots) await scan(root, fonts, 0);
  return fonts;
}

async function scan(dir: string, fonts: InstalledFont[], depth: number) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth < 5) await scan(path, fonts, depth + 1);
    } else if (/\.(ttf|otf|ttc|otc)$/i.test(entry.name)) {
      try {
        fonts.push(...readFaces(await fs.readFile(path)));
      } catch {
        // Unreadable, oversized or malformed: leave it out.
      }
    }
  }
}

/** The faces in a TrueType or OpenType file or collection. */
export function readFaces(bytes: Uint8Array): InstalledFont[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: InstalledFont[] = [];
  const starts: number[] = [];
  if (view.getUint32(0) === 0x74746366 /* ttcf */) {
    const count = Math.min(view.getUint32(8), 64);
    for (let i = 0; i < count; i++) starts.push(view.getUint32(12 + i * 4));
  } else {
    starts.push(0);
  }
  for (const start of starts) {
    let names = 0;
    let post = 0;
    const tables = view.getUint16(start + 4);
    for (let i = 0; i < tables; i++) {
      const record = start + 12 + i * 16;
      const tag = view.getUint32(record);
      if (tag === 0x6e616d65 /* name */) names = view.getUint32(record + 8);
      if (tag === 0x706f7374 /* post */) post = view.getUint32(record + 8);
    }
    const family = names ? familyName(view, names) : "";
    if (family) out.push({ family, monospaced: post !== 0 && view.getUint32(post + 12) !== 0 });
  }
  return out;
}

/** Prefers the typographic family (16), in English. */
function familyName(view: DataView, table: number): string {
  const count = view.getUint16(table + 2);
  const strings = table + view.getUint16(table + 4);
  let best = "";
  let rank = 0;
  for (let i = 0; i < count; i++) {
    const at = table + 6 + i * 12;
    const platform = view.getUint16(at);
    const language = view.getUint16(at + 4);
    const id = view.getUint16(at + 6);
    if (id !== 1 && id !== 16) continue;
    const wide = platform === 0 || platform === 3;
    if (!wide && !(platform === 1 && view.getUint16(at + 2) === 0)) continue;
    const english = (platform === 3 && language === 0x409) || (platform === 1 && language === 0);
    const score = 1 + (wide ? 1 : 0) + (english ? 2 : 0) + (id === 16 ? 4 : 0);
    if (score <= rank) continue;
    const length = view.getUint16(at + 8);
    const from = strings + view.getUint16(at + 10);
    let text = "";
    const step = wide ? 2 : 1;
    for (let k = 0; k + step <= length; k += step) {
      text += String.fromCharCode(wide ? view.getUint16(from + k) : view.getUint8(from + k));
    }
    best = text;
    rank = score;
  }
  return best;
}
