/** Choices kept in this browser and shared by everything the plugin shows: the
 * settings page and the panel change one another at once. */
import { useCallback, useEffect, useSyncExternalStore } from "react";

const PREFIX = "bb-plugin-workspace-ui:";
/** Raw JSON by key. Also holds what storage refused to take. */
const kept = new Map<string, string | null>();
const heard = new Set<() => void>();

function raw(key: string): string | null {
  try {
    const stored = localStorage.getItem(PREFIX + key);
    if (stored !== null) return stored;
  } catch {
    // Private mode: the choice lasts for this window only.
  }
  return kept.get(key) ?? null;
}
function put(key: string, value: string) {
  try {
    localStorage.setItem(PREFIX + key, value);
    kept.delete(key);
  } catch {
    kept.set(key, value);
  }
  for (const tell of [...heard]) tell();
}
const hear = (tell: () => void) => {
  heard.add(tell);
  return () => void heard.delete(tell);
};

export function useStored<T>(key: string, initial: T): [T, (next: T) => void] {
  const text = useSyncExternalStore(hear, () => raw(key));
  let value = initial;
  if (text !== null)
    try {
      value = JSON.parse(text) as T;
    } catch {
      // Something odd was stored: the usual value stands.
    }
  const set = useCallback((next: T) => put(key, JSON.stringify(next)), [key]);
  return [value, set];
}

/** One place of the window says that it is on screen, another one hears it. */
export function makeSign() {
  let shown = 0;
  const heard = new Set<() => void>();
  const count = (by: number) => {
    shown += by;
    for (const one of [...heard]) one();
  };
  const hear = (one: () => void) => {
    heard.add(one);
    return () => void heard.delete(one);
  };
  const useSay = () => useEffect(() => {
    count(1);
    return () => count(-1);
  }, []);
  const useHear = () => useSyncExternalStore(hear, () => shown > 0);
  return [useSay, useHear] as const;
}
