/** Which language the window speaks. bb itself is English and has no setting
 * for it; translation plugins rewrite its labels in place. So the labels are
 * the only thing to go by, and they are read, never changed. */
import { useSyncExternalStore } from "react";
import { getLang, onLang, setLang, type Lang } from "./lang";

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
const known = (value: string | null): Lang | null => (value === "ru" || value === "en" ? value : null);
let pick: Pick = known(read(PICK)) ?? "auto";
let seen: Lang = known(read(SEEN)) ?? "en";
const settle = () => setLang(pick === "auto" ? seen : pick);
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
  return () => {
    observer.disconnect();
    clearTimeout(doubt);
    clearTimeout(pause);
  };
}

/** Runs something only while the interface is Russian. */
export function whileRussian(start: () => () => void) {
  let stop: (() => void) | undefined;
  const turn = () => {
    if (getLang() === "ru") stop ??= start();
    else {
      stop?.();
      stop = undefined;
    }
  };
  turn();
  const off = onLang(turn);
  return () => {
    off();
    stop?.();
  };
}

export const useLang = () => useSyncExternalStore(onLang, getLang);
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
