/** Which language the window speaks. With a language picked, the whole of bb is
 * put into it (speak.ts). With none, the plugin follows bb: another translator
 * may have rewritten its labels, so they are read to find out. */
import { useSyncExternalStore } from "react";
import { EN } from "./en";
import { base, fromEnglish, getLang, onLang, setLang, wordsAge, type Lang, type Phrase } from "./lang";
import { makeSpeaker, speakOn, type Phrases } from "./speak";

/** "auto" leaves bb as it is. */
export type Pick = "auto" | Lang;
const PICK = "bb-plugin-workspace-ui:lang";
const SEEN = "bb-plugin-workspace-ui:lang-seen";
/** A translator starts a moment after bb: English must last this long to count. */
const SURE = 1500;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Without storage the choice lasts until the window closes.
  }
};
const CODE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;
const code = (value: string | null): Lang | null => (value !== null && CODE.test(value) ? value : null);
let pick: Pick = code(read(PICK)) ?? "auto";
let seen: Lang = read(SEEN) === "ru" ? "ru" : "en";

/* The dictionary of the picked language, once it has come. */
let book: { lang: Lang; bb: Phrases; own: Readonly<Record<string, Phrase>> } | null = null;
const NONE = {};
/* The plugin's own words are kept here, so the next window starts with them. */
const OWN = "bb-plugin-workspace-ui:lang-own";
const keptOwn = (lang: Lang): Readonly<Record<string, Phrase>> | null => {
  try {
    const kept = JSON.parse(read(OWN) ?? "null") as { lang: Lang; own: Record<string, Phrase> } | null;
    return kept?.lang === lang ? kept.own : null;
  } catch {
    return null;
  }
};
const settle = () => {
  const lang = pick === "auto" ? seen : pick;
  if (lang === "ru" || lang === "en") return setLang(lang, NONE);
  const own = book?.lang === lang ? book.own : keptOwn(lang);
  // The words change all at once, when there is something to say.
  if (own) setLang(lang, own);
};
settle();

/** bb's own buttons: the first words of their labels in each language. */
const RUSSIAN = /^(Главная|Плагины|Навыки|Настройки|Назад|Вперёд)(?![а-яё])/;
const ENGLISH = /^(Home|Plugins|Skills|Settings|Go back|Go forward|Back|Forward)(?![a-z])/;

export function spoken(doc: Document): Lang | null {
  let english = false;
  for (const button of Array.from(doc.querySelectorAll("button[aria-label], a[aria-label]"))) {
    const label = button.getAttribute("aria-label")!;
    if (RUSSIAN.test(label)) return "ru";
    english ||= ENGLISH.test(label);
  }
  return english ? "en" : null;
}

export function followLanguage(doc: Document) {
  let doubt: ReturnType<typeof setTimeout> | undefined;
  let pause: ReturnType<typeof setTimeout> | undefined;
  const accept = (now: Lang) => {
    seen = now;
    write(SEEN, now);
    settle();
  };
  const look = () => {
    // The labels are our own doing then.
    if (pick !== "auto") return;
    const now = spoken(doc);
    if (now === seen || now === null) {
      clearTimeout(doubt);
      doubt = undefined;
    } else if (now === "ru") accept(now);
    else doubt ??= setTimeout(() => {
      doubt = undefined;
      if (spoken(doc) === now) accept(now);
    }, SURE);
  };
  look();
  const observer = new MutationObserver(() => {
    pause ??= setTimeout(() => {
      pause = undefined;
      look();
    }, 300);
  });
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label"] });
  const off = hearPick(look);
  return () => {
    off();
    observer.disconnect();
    clearTimeout(doubt);
    clearTimeout(pause);
  };
}

export function useLang(): Lang {
  useSyncExternalStore(onLang, wordsAge);
  return getLang();
}
const picked = new Set<() => void>();
const hearPick = (tell: () => void) => {
  picked.add(tell);
  return () => void picked.delete(tell);
};
export const usePick = () => useSyncExternalStore(hearPick, () => pick);
export function setPick(next: Pick) {
  pick = next;
  write(PICK, next);
  settle();
  for (const tell of [...picked]) tell();
}

/** Names this plugin gives to bb once, when it starts. bb draws them itself, so
 * they are given in English and said like the rest of bb's words. */
const GIVEN = ["Что сейчас", "Следующая вкладка", "Предыдущая вкладка", "Команда", "Результаты", "Доска", "Агенты", "Скиллы", "Коннекторы", "Поиск, новый чат и проекты в одной колонке", "Проекты слева, чаты, агенты и worktree справа"] as const;
export const given = (russian: (typeof GIVEN)[number]) => EN[russian]!;
const names = (): Phrases => Object.fromEntries(GIVEN.map((russian) => [EN[russian]!, base() === "ru" ? russian : fromEnglish(EN[russian]!)]));

const WORDS = "/api/v1/plugins/workspace-ui/http/words?lang=";
const PAUSE = 4000;
/** This plugin's own English, which has a dictionary of its own. */
const MINE = new Set(Object.values(EN));
/** Puts bb into the picked language and keeps it there. */
export function speakLanguage(doc: Document, get: typeof fetch = fetch) {
  let stop: (() => void) | undefined;
  let told: string | undefined;
  let gone = false;
  const page = doc.documentElement;
  const before = page.lang;
  const met = new Set<string>();
  const sent = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    timer = undefined;
    const phrases = [...met].slice(0, 300);
    met.clear();
    if (phrases.length === 0) return;
    void get("/api/v1/plugins/workspace-ui/http/missed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(phrases) }).catch(() => undefined);
  };
  const missed = (text: string) => {
    if (text.length > 400 || MINE.has(text) || sent.has(text) || sent.size > 3000) return;
    sent.add(text);
    met.add(text);
    timer ??= setTimeout(send, PAUSE);
  };
  const start = () => {
    const lang = getLang();
    const all = book?.lang === lang && pick === lang ? book.bb : null;
    // Another translator says bb in Russian then, but not what agents do.
    const steps = pick === "auto" && lang === "ru" && book?.lang === "ru" ? book.bb : null;
    const key = `${lang} ${Object.keys(all ?? {}).length} ${Object.keys(steps ?? {}).length}`;
    if (key === told) return;
    told = key;
    stop?.();
    page.lang = all ? lang : before;
    if (lang === "en") return void (stop = undefined);
    const ends = [speakOn(doc, makeSpeaker(lang, { ...all, ...names() }), all ? missed : undefined)];
    if (steps) ends.push(speakOn(doc, makeSpeaker(lang, steps), undefined, true));
    stop = () => ends.forEach((end) => end());
  };
  let asked: Lang | undefined;
  const load = (again = false) => {
    const lang = pick === "auto" ? getLang() : pick;
    if (lang === "en" || (book?.lang === lang && !again)) return start();
    start();
    if (asked === lang && !again) return;
    asked = lang;
    get(WORDS + encodeURIComponent(lang))
      .then((answer) => (answer.ok ? (answer.json() as Promise<{ bb: Phrases; own: Record<string, Phrase> }>) : Promise.reject(new Error(String(answer.status)))))
      .then(({ bb, own }) => {
        if (gone || (pick === "auto" ? getLang() : pick) !== lang) return;
        book = { lang, bb, own };
        if (lang !== "ru") write(OWN, JSON.stringify({ lang, own }));
        told = undefined;
        settle();
        start();
      }, () => undefined)
      .finally(() => (asked = undefined));
  };
  load();
  const offs = [hearPick(() => load()), onLang(() => load()), onMore(() => load(true))];
  return () => {
    gone = true;
    for (const off of offs) off();
    clearTimeout(timer);
    stop?.();
    page.lang = before;
  };
}
/* New words have been made for the language in use. */
const more = new Set<() => void>();
const onMore = (tell: () => void) => {
  more.add(tell);
  return () => void more.delete(tell);
};
export const moreWords = () => {
  for (const tell of [...more]) tell();
};
