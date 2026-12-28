import { useSyncExternalStore } from "react";
import { stateOf, type Thread } from "./model";

/** Open chats, as in a browser. The strip is drawn once per chat pane, so its
 * state lives here and in localStorage, not in a component. */
export interface Tab {
  id: string;
  /** When it was last looked at: the stalest tab gives way to a new one. */
  at: number;
}
export const MAX_TABS = 12;
const KEY = "bb-plugin-workspace-ui:tabs";

/** Opens or refreshes a tab. Past the limit the longest unused one closes. */
export function visit(tabs: readonly Tab[], id: string, at: number): Tab[] {
  const next = tabs.some((t) => t.id === id)
    ? tabs.map((t) => (t.id === id ? { id, at } : t))
    : [...tabs, { id, at }];
  while (next.length > MAX_TABS) {
    const stale = next.reduce((a, b) => (b.id !== id && (a.id === id || b.at < a.at) ? b : a));
    next.splice(next.indexOf(stale), 1);
  }
  return next;
}

/** Leaving a chat is the last look at it. A tab closed meanwhile stays closed. */
export const leave = (tabs: readonly Tab[], id: string, at: number): Tab[] => tabs.map((t) => (t.id === id ? { id, at } : t));

/** How long an agent's tab stays after the agent is done and was last seen. */
export const STAYS = 5 * 60_000;
/** Whether an agent's tab has served: the agent is done, its answer or failure
 * was read, and a while has passed. One that works or asks keeps its tab. */
export function isSpent(agent: Thread, at: number, now: number) {
  const state = stateOf(agent);
  if (agent.isUnread || (state !== "done" && state !== "error")) return false;
  return now - Math.max(at, agent.experimental_statusChangedAt, agent.lastReadAt ?? 0) > STAYS;
}

/** The tab to show after one closes: its right neighbour, else its left. */
export function neighbour(ids: readonly string[], id: string): string | null {
  const i = ids.indexOf(id);
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/** Tabs of one project stand together, groups in the order they were opened. */
export function groupTabs(ids: readonly string[], groupOf: (id: string) => string): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(groupOf(id), [...(groups.get(groupOf(id)) ?? []), id]);
  return [...groups];
}

function read(): Tab[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((t): t is Tab => typeof t?.id === "string" && typeof t?.at === "number").slice(-MAX_TABS)
      : [];
  } catch {
    return [];
  }
}

let raw: string | null = null;
let current: Tab[] = [];
const listeners = new Set<() => void>();

function snapshot() {
  const now = localStorage.getItem(KEY);
  if (now !== raw) {
    raw = now;
    current = read();
  }
  return current;
}

export function setTabs(change: (tabs: Tab[]) => Tab[]) {
  localStorage.setItem(KEY, JSON.stringify(change(snapshot())));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The strip as it is drawn, for the keyboard: by project, agents after their main. */
let drawn: readonly string[] = [];
export const setDrawn = (ids: readonly string[]) => {
  drawn = ids;
};
/** The tab `by` steps from this one, round the ends; from no tab, the first or last. */
export function besideTab(id: string | null, by: 1 | -1, ids: readonly string[] = drawn.filter((one) => one === id || snapshot().some((t) => t.id === one))): string | null {
  const at = id ? ids.indexOf(id) : -1;
  const next = at < 0 ? (by > 0 ? 0 : ids.length - 1) : (at + by + ids.length) % ids.length;
  return ids[next] === id ? null : (ids[next] ?? null);
}

export const useTabs = () => useSyncExternalStore(subscribe, snapshot);
