/** The words of the plugin in the language of the interface. Russian is what
 * the sources say; en.ts holds the English for each phrase. */
import { EN, EN_FORMS } from "./en";

export type Lang = "ru" | "en";
/** A language is named in itself, whatever the interface speaks. */
export const NATIVE: Record<Lang, string> = { ru: "Русский", en: "English" };
let lang: Lang = "en";
const heard = new Set<() => void>();

export const getLang = () => lang;
export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  for (const tell of [...heard]) tell();
}
export function onLang(tell: () => void) {
  heard.add(tell);
  return () => void heard.delete(tell);
}

/** For dates. */
export const locale = () => (lang === "ru" ? "ru-RU" : "en-GB");

/** A phrase, with {0}, {1}… replaced by the given values. */
export function tr(russian: string, ...values: (string | number)[]): string {
  const phrase = lang === "ru" ? russian : (EN[russian] ?? russian);
  return values.length === 0 ? phrase : phrase.replace(/\{(\d)\}/g, (all, i) => String(values[+i] ?? all));
}

/** A number with its noun: "2 чата", "2 chats". */
export function plural(n: number, one: string, few: string, many: string): string {
  if (lang === "en") {
    const [single, several] = EN_FORMS[one] ?? [one, many];
    return `${n} ${n === 1 ? single : several}`;
  }
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}
