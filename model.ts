import { tr } from "./lang";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

export type Thread = PluginSidebarThread;

const BUSY = new Set(["starting", "active", "stopping"]);

export const isWorking = (t: Thread) =>
  BUSY.has(t.status) ||
  t.activity.workflows + t.activity.backgroundAgents + t.activity.backgroundCommands > 0;

export type State = "question" | "error" | "working" | "fresh" | "done";

/** What a thread is doing, in the terms the panel speaks. A finished agent is
 * "done", never "waiting": it has reported to its parent chat already. */
export function stateOf(t: Thread): State {
  if (t.hasPendingInteraction || t.indicator === "waiting-for-input") return "question";
  if (isWorking(t)) return "working";
  if (t.status === "error" || t.indicator === "unread-error" || t.queuedWork === "failed")
    return "error";
  // bb gives the "unread" indicator to main chats only, yet lights the dot on
  // its icon for an agent's chat as well: that one is known by isUnread.
  return t.indicator === "unread-success" || (t.isUnread && t.status === "idle") ? "fresh" : "done";
}

/** Whether the chat stands still until the user acts: an open question, or a
 * failure nobody has seen. An agent's failure goes to its parent chat. A new
 * answer is not a question: see isNews. */
export function needsYou(t: Thread, isAgent: boolean) {
  return stateOf(t) === "question" || (!isAgent && t.indicator === "unread-error" && !isWorking(t));
}

/** An agent's chat that keeps the dot on bb's icon lit. */
export const isNew = (t: Thread) => t.isUnread && (stateOf(t) === "fresh" || stateOf(t) === "error");
/** Whether the main chat was told how the agent ended: then reading the main
 * chat is enough. Not so for what the user has marked as unread by hand, which
 * has no reading time at all. */
export const isTold = (t: Thread) => t.lastReadAt !== null && (t.parentNotifications === "auto" || (t.parentNotifications === "stuck" && t.status === "error"));

/** An answer the user has not opened yet, the chat's own or its agents'. A chat
 * whose agents still work has only reported on the way, so it is not news. */
export function isNews(t: Thread, agents: readonly Thread[]) {
  if ([t, ...agents].some((a) => stateOf(a) === "working") || needsYou(t, false)) return false;
  return stateOf(t) === "fresh" || agents.some((a) => isNew(a) && isTold(a));
}
/** Agents whose own chat has to be opened. */
export const untold = (agents: readonly Thread[]) => agents.filter((a) => isNew(a) && !isTold(a));

/** The agents that are read together with their main chat. */
export function readWith(main: Thread, agents: readonly Thread[]): Thread[] {
  return main.isUnread ? [] : agents.filter((a) => isNew(a) && isTold(a));
}

export interface Tree {
  roots: Thread[];
  children: Map<string, Thread[]>;
}

const RANK: Record<State, number> = { question: 0, error: 1, working: 2, fresh: 3, done: 3 };
export const rank = (t: Thread) => RANK[stateOf(t)];
export const touched = (t: Thread) =>
  Math.max(t.latestAttentionAt, t.experimental_statusChangedAt, t.createdAt);

/** Parents and their agents within one project. Never drops a thread: an
 * orphan, or a member of a parent cycle, becomes a root. */
export function buildTree(threads: readonly Thread[]): Tree {
  const byId = new Map(threads.map((t) => [t.id, t]));
  const parentOf = (t: Thread) => {
    const parent = t.parentThreadId ? byId.get(t.parentThreadId) : undefined;
    return parent && parent.projectId === t.projectId ? parent : undefined;
  };
  const inCycle = (t: Thread) => {
    const seen = new Set<string>();
    for (let at = parentOf(t); at && !seen.has(at.id); at = parentOf(at)) {
      if (at.id === t.id) return true;
      seen.add(at.id);
    }
    return false;
  };
  const roots: Thread[] = [];
  const children = new Map<string, Thread[]>();
  for (const t of threads) {
    const parent = parentOf(t);
    if (!parent || inCycle(t)) roots.push(t);
    else children.set(parent.id, [...(children.get(parent.id) ?? []), t]);
  }
  roots.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || touched(b) - touched(a));
  for (const list of children.values())
    list.sort((a, b) => rank(a) - rank(b) || touched(b) - touched(a));
  return { roots, children };
}

export function descendants(tree: Tree, id: string): Thread[] {
  return (tree.children.get(id) ?? []).flatMap((t) => [t, ...descendants(tree, t.id)]);
}

export interface Place {
  key: string;
  environmentId: string | null;
  label: string | null;
  isWorktree: boolean;
  roots: Thread[];
}

/** Root chats grouped by the git checkout they run in: the project's own
 * folder first, then worktrees, then chats that have no branch. */
export function groupByPlace(roots: readonly Thread[]): Place[] {
  const places = new Map<string, Place>();
  for (const t of roots) {
    const env = t.environment;
    const git = env !== null && env.id !== null && (env.branchName !== null || env.isWorktree === true);
    const key = git ? env.id! : "none";
    let place = places.get(key);
    if (!place) {
      place = {
        key,
        environmentId: git ? env.id : null,
        label: git ? (env.branchName ?? env.name ?? "worktree") : null,
        isWorktree: git && env.isWorktree === true,
        roots: [],
      };
      places.set(key, place);
    }
    place.roots.push(t);
  }
  const order = (p: Place) => (p.environmentId === null ? 2 : p.isWorktree ? 1 : 0);
  return [...places.values()].sort((a, b) => order(a) - order(b));
}

export function ago(at: number, now: number) {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return tr("сейчас");
  if (min < 60) return tr("{0} мин", min);
  if (min < 1440) return tr("{0} ч", Math.floor(min / 60));
  return tr("{0} д", Math.floor(min / 1440));
}
