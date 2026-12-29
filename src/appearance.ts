// The look the user picks: color scheme, accent color and fonts.
import { type Message, msg, t } from "./i18n";
import { setColorScheme, setTheme, type TextStyle, type Theme } from "nsh";
import type { TextViewStyles } from "nsh/base";
import base from "../theme.json";

export const MIN_SIZE = 11;
export const MAX_SIZE = 28;
export const MIN_SPACING = 1.2;
export const MAX_SPACING = 2.2;

export type Scheme = "system" | "light" | "dark";

/** Accent presets: the color on light and on dark surfaces. */
export const ACCENTS: { name: Message; light: number; dark: number }[] = [
  { name: msg("紫色"), light: 0x7c3aed, dark: 0x8b7cf7 },
  { name: msg("蓝色"), light: 0x2563eb, dark: 0x5b9bf5 },
  { name: msg("青色"), light: 0x0e7490, dark: 0x2bb5c9 },
  { name: msg("绿色"), light: 0x15803d, dark: 0x3fb873 },
  { name: msg("橙色"), light: 0xc2410c, dark: 0xf08a3c },
  { name: msg("红色"), light: 0xdc2626, dark: 0xef6461 },
  { name: msg("粉色"), light: 0xdb2777, dark: 0xec6aa8 },
];

/** Generic families offered before the installed ones. */
export const GENERIC_FONTS: [string, Message][] = [
  ["sans-serif", msg("系统无衬线")],
  ["serif", msg("系统衬线")],
  ["monospace", msg("系统等宽")],
];

export interface Look {
  scheme: Scheme;
  /** A preset's light color, or a custom color; `null` is the default. */
  accent: number | null;
  /** Empty: the default font. */
  ui_font: string;
  /** Empty: monospaced in the editor, the interface font in the preview. */
  editor_font: string;
  editor_size: number;
  line_spacing: number;
  line_numbers: boolean;
  soft_wrap: boolean;
  /** A preview style's id (`paper.ts`). */
  preview_style: string;
}

export const DEFAULT_LOOK: Look = {
  scheme: "dark",
  accent: null,
  ui_font: "",
  editor_font: "",
  editor_size: 14,
  line_spacing: 1.6,
  line_numbers: false,
  soft_wrap: true,
  preview_style: "default",
};

/** Fills what is missing or of the wrong type in `raw` from `defaults`. */
export function withDefaults<T extends object>(defaults: T, raw: unknown): T {
  const out = { ...defaults } as Record<string, unknown>;
  if (raw && typeof raw === "object") {
    for (const key of Object.keys(defaults)) {
      const value = (raw as Record<string, unknown>)[key];
      if (value !== undefined && value !== null && (out[key] === null || typeof value === typeof out[key])) {
        out[key] = value;
      }
    }
  }
  return out as T;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalize(raw: unknown): Look {
  const look = withDefaults(DEFAULT_LOOK, raw);
  if (!["system", "light", "dark"].includes(look.scheme)) look.scheme = DEFAULT_LOOK.scheme;
  if (typeof look.accent !== "number") look.accent = null;
  look.editor_size = clamp(look.editor_size, MIN_SIZE, MAX_SIZE);
  look.line_spacing = clamp(Math.round(look.line_spacing * 10) / 10, MIN_SPACING, MAX_SPACING);
  return look;
}

export function apply(look: Look) {
  setColorScheme(look.scheme);
  setTheme(themeFor(look));
}

export function themeFor(look: Look): Theme {
  const [light, dark] = accentColors(look.accent);
  const colors = (mode: "light" | "dark", color: number): Record<string, string> => {
    const vars: Record<string, string> = { ...base.cssVars[mode] };
    for (const name of ["primary", "ring", "sidebar-primary", "sidebar-ring"]) vars[name] = hex(color);
    vars["primary-foreground"] = hex(inkOn(color));
    if ((look.accent ?? ACCENTS[0].light) !== ACCENTS[0].light) {
      vars["accent"] = hex(mode === "light" ? mix(0xffffff, color, 0.12) : mix(0x1e1e1e, color, 0.22));
      vars["accent-foreground"] = hex(mode === "light" ? mix(color, 0, 0.35) : mix(color, 0xffffff, 0.8));
    }
    return vars;
  };
  const shared: Record<string, string> = { ...base.cssVars.theme };
  if (look.ui_font) shared["font-sans"] = cssFamily(look.ui_font);
  return { cssVars: { theme: shared, light: colors("light", light), dark: colors("dark", dark) } };
}

/** Themes leave a bare `serif` to the system, so that one goes on as a class. */
export const uiFontClass = (look: Look) => (look.ui_font === "serif" ? "font-serif" : "");

export const editorFamily = (look: Look) => (look.editor_font ? cssFamily(look.editor_font) : null);
export const editorLine = (look: Look) => Math.round(look.editor_size * look.line_spacing);

/** Fits the preview's typography to the editor's font. */
export function previewStyles(look: Look): TextViewStyles {
  // `TextView`'s sizes are drawn for a 15pt body; keep their ratios.
  const scaled = (size: number) => Math.round((size * look.editor_size) / DEFAULT_LOOK.editor_size);
  const sized = (size: number, line: number): TextStyle => ({
    fontSize: scaled(size),
    lineHeight: Math.round(scaled(size) * line),
  });
  return {
    root: {
      fontFamily: cssFamily(look.editor_font || look.ui_font || "sans-serif"),
      ...sized(15, look.line_spacing + 0.1),
    },
    code: { fontSize: scaled(13) },
    heading1: sized(27, 1.25),
    heading2: sized(20, 1.35),
    heading3: sized(17, 1.35),
    heading4: sized(15, 1.35),
    heading5: sized(15, 1.35),
    heading6: sized(15, 1.35),
    codeBlockCode: sized(13, 1.6),
    table: sized(14, 1.55),
  };
}

export const isGeneric = (font: string) => GENERIC_FONTS.some(([id]) => id === font);

/** A family as a CSS `font-family` value, falling back to the system's. */
export const cssFamily = (font: string) => (isGeneric(font) ? font : `"${font}", sans-serif`);

export function fontTitle(font: string, fallback: string) {
  if (!font) return fallback;
  const generic = GENERIC_FONTS.find(([id]) => id === font);
  return generic ? t(generic[1]) : font;
}

export function accentColors(accent: number | null): [number, number] {
  const preset = accent === null ? ACCENTS[0] : ACCENTS.find((a) => a.light === accent);
  return preset ? [preset.light, preset.dark] : [accent!, accent!];
}

export const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

export function parseHex(text: string): number | null {
  const digits = text.trim().replace(/^#+/, "");
  return /^[0-9a-fA-F]{6}$/.test(digits) ? parseInt(digits, 16) : null;
}

const channels = (color: number) => [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];

function mix(from: number, to: number, amount: number) {
  const a = channels(from);
  const b = channels(to);
  return a.reduce((out, value, i) => (out << 8) | Math.round(value + (b[i] - value) * amount), 0);
}

/** Text that stays readable on `color`. */
function inkOn(color: number) {
  const [r, g, b] = channels(color);
  return 0.299 * r + 0.587 * g + 0.114 * b > 200 ? 0x1e1e1e : 0xffffff;
}
