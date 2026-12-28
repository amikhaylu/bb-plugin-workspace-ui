/** Chats as the start page and the board show them: one item per main chat,
 * put on the lane that says what is needed from the user. */
import { useEffect, useMemo, useState } from "react";
import { experimental_useSidebarThreads as useSidebarThreads } from "@get-bb/plugin-sdk/app";
import { arrange, flat } from "./board";
import { useLang } from "./follow";
import { tr } from "./lang";
import { buildTree, descendants, isNews, needsYou, stateOf, touched, untold, type State, type Thread } from "./model";
import { chatStatus, dress, useBoard, useHelper, useLooks, type Dressed } from "./ui";

export type Lane = "waits" | "works" | "news" | "done";
export const LANES: [Lane, string][] = [
  ["waits", "Ждёт вас"],
  ["works", "Работают"],
  ["news", "Новые ответы"],
  ["done", "Готово"],
];
export const laneName = (lane: Lane) => tr(LANES.find(([id]) => id === lane)![1]);

export interface Item {
  thread: Thread;
  ws: Dressed;
  lane: Lane;
  state: State;
  words: string;
  agents: Thread[];
  /** Agents at work now. */
  busy: number;
  /** The chat to open: an agent's question is answered in the agent's own, and
   * so is read an answer the main chat was not told of. */
  target: Thread;
}

export function itemsOf(threads: readonly Thread[], list: readonly Dressed[], helper: string | null, now: number): Item[] {
  const alive = threads.filter((t) => !t.isArchived && !t.isHidden && t.id !== helper);
  const items = list.flatMap((ws) => {
    const tree = buildTree(alive.filter((t) => t.projectId === ws.project.id));
    return tree.roots.map((thread): Item => {
      const agents = descendants(tree, thread.id);
      const [state, words] = chatStatus(thread, agents, now);
      const busy = agents.filter((t) => stateOf(t) === "working").length;
      const base = { thread, ws, agents, busy, target: thread };
      if (needsYou(thread, false)) return { ...base, lane: "waits", state, words };
      const asking = agents.find((t) => needsYou(t, true));
      if (asking) return { ...base, lane: "waits", state: "question", words: tr("Вопрос у агента"), target: asking };
      if (state === "working") return { ...base, state, words, lane: "works" };
      if (isNews(thread, agents)) return { ...base, state, words, lane: "news" };
      const own = untold(agents)[0];
      return own ? { ...base, state, words, lane: "news", target: own } : { ...base, state, words, lane: "done" };
    });
  });
  return items.sort((a, b) => touched(b.thread) - touched(a.thread));
}

/** Projects in the user's order, dressed, with the board they lie on. */
export function useProjects() {
  const { threads, projects, status } = useSidebarThreads();
  const { looks, save } = useLooks();
  const { board: saved, save: saveBoard } = useBoard();
  const board = useMemo(() => arrange(saved, dress(projects, {}).map((d) => d.project.id), projects.find((p) => p.isPersonal)?.id), [saved, projects]);
  const lang = useLang();
  const list = useMemo(() => {
    const faces = new Map(dress(projects, looks).map((d) => [d.project.id, d]));
    return flat(board).flatMap((id) => faces.get(id) ?? []);
  }, [projects, looks, board, lang]);
  return { threads, status, looks, save, board, saveBoard, list };
}

export function useItems() {
  const all = useProjects();
  const helper = useHelper();
  const lang = useLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const items = useMemo(() => itemsOf(all.threads, all.list, helper.id, now), [all.threads, all.list, helper.id, now, lang]);
  return { ...all, items, now };
}
