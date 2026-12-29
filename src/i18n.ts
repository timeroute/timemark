// The interface language: Simplified Chinese or English.
import { locale, localeSettings, signal, untracked } from "nsh";
import { EN, type Message } from "./messages";

export type { Message };
export type Language = "zh" | "en";
export type LanguageChoice = "system" | Language;

export const LANGUAGES: [Language, string][] = [
  ["zh", "简体中文"],
  ["en", "English"],
];

export const validChoice = (value: string): value is LanguageChoice => ["system", "zh", "en"].includes(value);

/** The first preferred language the app has, else English. */
export function pickLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const primary = tag.toLowerCase().split(/[-_]/)[0];
    if (primary === "zh" || primary === "yue" || primary === "cmn") return "zh";
    if (primary === "en") return "en";
  }
  return "en";
}

const chosen = signal<Language>("en");

/** The language in effect. Reading it in a view follows changes. */
export const language = () => chosen();

/** The system's language. */
export function systemLanguage(): Language {
  const tags = localeSettings().languages;
  return pickLanguage(tags.length ? tags : [locale()]);
}

/** Whether that changed the language in effect. */
export function setLanguage(choice: LanguageChoice) {
  const next = choice === "system" ? systemLanguage() : choice;
  const changed = next !== untracked(chosen);
  chosen.set(next);
  return changed;
}

/** Marks text kept in a constant, to be translated by `t` where it is shown. */
export const msg = <M extends Message>(text: M) => text;

/** Text in the current language; `{0}`, `{1}` … take `args`. */
export function t(text: Message, ...args: (string | number)[]): string {
  let out: string = text;
  if (chosen() === "en") {
    const english: string = EN[text];
    // "one thing|many things" agrees with the first argument.
    const forms = english.split("|");
    out = forms.length === 2 ? forms[args[0] === 1 ? 0 : 1] : english;
  }
  return args.length ? out.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)])) : out;
}
