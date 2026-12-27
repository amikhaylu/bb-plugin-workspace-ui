/** The words of the plugin in the language of the interface. Russian is what
 * the sources say, en.ts holds the English for each phrase, and every other
 * language comes as a dictionary from the English (speak.ts, words.ts). */
import { EN, EN_FORMS } from "./en";

/** A language code as browsers know them: "ru", "es", "pt-BR". */
export type Lang = string;
/** A phrase, or its forms by number: "one", "few", "many", "other". */
export type Phrase = string | Partial<Record<Intl.LDMLPluralRule, string>>;
let lang: Lang = "en";
let own: Readonly<Record<string, Phrase>> = {};
const heard = new Set<() => void>();

export const getLang = () => lang;
let age = 0;
/** Grows with every change of the words, also within one language. */
export const wordsAge = () => age;
/** What is written in two languages only: texts for agents, names of roles. */
export const base = (): "ru" | "en" => (lang === "ru" ? "ru" : "en");
export function setLang(next: Lang, words: Readonly<Record<string, Phrase>> = {}) {
  if (next === lang && words === own) return;
  lang = next;
  own = words;
  age++;
  for (const tell of [...heard]) tell();
}
export function onLang(tell: () => void) {
  heard.add(tell);
  return () => void heard.delete(tell);
}

/** For dates. */
export const locale = () => (lang === "ru" ? "ru-RU" : lang === "en" ? "en-GB" : lang);

/** Known by their script, not by a country. */
const SCRIPT: Record<Lang, string> = { "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" };
/** The name of a language in that very language: "Русский", "Español". */
export function nameOf(code: Lang, inside: Lang = code): string {
  try {
    const name = new Intl.DisplayNames([inside], { type: "language" }).of(SCRIPT[code] ?? code) ?? code;
    return name.charAt(0).toLocaleUpperCase(inside) + name.slice(1);
  } catch {
    return code;
  }
}

const rules = new Map<Lang, Intl.PluralRules>();
/** The form a number asks for. */
export function formOf(phrase: Phrase, n: number, code: Lang = lang): string {
  if (typeof phrase === "string") return phrase;
  if (!rules.has(code)) rules.set(code, new Intl.PluralRules(code));
  return phrase[rules.get(code)!.select(n)] ?? phrase.other ?? phrase.many ?? Object.values(phrase)[0] ?? "";
}

/** English put into the language of the interface. */
export function fromEnglish(english: string): string {
  const said = Object.hasOwn(own, english) ? own[english]! : english;
  return typeof said === "string" ? said : formOf(said, 1);
}

/** A phrase, with {0}, {1}… replaced by the given values. */
export function tr(russian: string, ...values: (string | number)[]): string {
  const phrase = lang === "ru" ? russian : fromEnglish(EN[russian] ?? russian);
  return values.length === 0 ? phrase : phrase.replace(/\{(\d)\}/g, (all, i) => String(values[+i] ?? all));
}

/** A number with its noun: "2 чата", "2 chats". */
export function plural(n: number, one: string, few: string, many: string): string {
  if (lang !== "ru") {
    const [single, several] = EN_FORMS[one] ?? [one, many];
    const forms = own[`{0} ${several}`];
    if (forms) return formOf(forms, n).replace("{0}", String(n));
    return `${n} ${n === 1 ? single : several}`;
  }
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}
