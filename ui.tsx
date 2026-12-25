/** Pieces shared by the panel, the tabs and the agents page. */
import { tr } from "./lang";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { experimental_Icon as Icon, useRealtime, useRpc, type PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import { EMPTY, type Board } from "./board";
import { COLORS } from "./colors";
import { ago, stateOf, touched, type State, type Thread } from "./model";
import type { Look, Looks, rpcContract } from "./server";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export function useLooks() {
  const rpc = useRpc<typeof rpcContract>();
  const [looks, setLooks] = useState<Looks>({});
  const load = useCallback(() => {
    rpc.call("looks_get", null).then(setLooks, () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("looks", load);
  const save = useCallback(
    (projectId: string, look: Look) => {
      setLooks((now) => ({ ...now, [projectId]: look }));
      rpc.call("looks_set", { projectId, look }).then(setLooks, load);
    },
    [rpc, load],
  );
  return { looks, save };
}

/** The user's order and groups of projects, shared by all windows. */
export function useBoard() {
  const rpc = useRpc<typeof rpcContract>();
  const [board, setBoard] = useState<Board>(EMPTY);
  const load = useCallback(() => {
    rpc.call("board_get", null).then(setBoard, () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("board", load);
  const save = useCallback(
    (next: Board) => {
      setBoard(next);
      rpc.call("board_set", next).catch(load);
    },
    [rpc, load],
  );
  return { board, save };
}

/** The one chat that looks after all projects. */
export function useHelper() {
  const rpc = useRpc<typeof rpcContract>();
  const [id, setId] = useState<string | null>(null);
  const load = useCallback(() => {
    rpc.call("helper_get", null).then((r) => setId(r.threadId), () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("helper", load);
  const open = useCallback(async () => {
    const { threadId } = await rpc.call("helper_open", null);
    setId(threadId);
    return threadId;
  }, [rpc]);
  return { id, open };
}

export interface Dressed {
  project: PluginSidebarProject;
  name: string;
  color: string;
  look: Look;
}

/** Projects in panel order with their name, colour and mark. */
export function dress(projects: readonly PluginSidebarProject[], looks: Looks): Dressed[] {
  return [...projects]
    .sort((a, b) => Number(a.isPersonal) - Number(b.isPersonal))
    .map((project, i) => {
      const look = looks[project.id] ?? {};
      return {
        project,
        look,
        name: look.name ?? (project.isPersonal ? tr("Личное") : project.name),
        color: COLORS[(look.color ?? i) % COLORS.length]!,
      };
    });
}

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
/** The first letter as it is seen: half of an emoji is a broken square. */
const first = (name: string) => [...new Intl.Segmenter().segment(name)][0]?.segment ?? "";
type Marked = Pick<Dressed, "name" | "color" | "look">;
/** The emoji on the tile: the chosen one, or the one the name begins with. */
const faceOf = (ws: Marked) => ws.look.emoji ?? (EMOJI.test(first(ws.name)) ? first(ws.name) : undefined);

export function Tile({ ws, size }: { ws: Marked; size: string }) {
  const face = faceOf(ws);
  return (
    <span
      className={cx("grid shrink-0 place-items-center font-semibold", size)}
      style={{ background: face ? `color-mix(in oklab, ${ws.color} 24%, transparent)` : ws.color, color: "#fff" }}
    >
      {face ?? first(ws.name).toUpperCase()}
    </span>
  );
}

/** The name beside its tile: an emoji already on the tile is not said twice. */
export function nameBeside(ws: Marked) {
  const face = faceOf(ws);
  return (face && ws.name.startsWith(face) && ws.name.slice(face.length).trim()) || ws.name;
}

/** A group's colour fills the whole plate under its projects. */
export const groupStyle = (color: string) => ({ "--ws-group": color }) as CSSProperties;

export const iconButton =
  "ws-press grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-foreground/80 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export const focus = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const TONE: Record<State, string> = {
  question: "text-amber-800 dark:text-amber-300",
  error: "text-red-800 dark:text-red-300",
  working: "text-emerald-800 dark:text-emerald-300",
  fresh: "text-blue-800 dark:text-blue-300",
  done: "text-foreground/75 dark:text-foreground/90",
};

export const DOT: Record<State, string> = {
  question: "bg-amber-500",
  error: "bg-red-500",
  working: "bg-emerald-500",
  fresh: "bg-blue-500",
  done: "",
};

/** The state as a sign, not a sentence: a blinking dot works, a question mark
 * waits for the user, a still dot is an answer not read yet. */
export function StateMark({ state }: { state: State }) {
  if (state === "working")
    return (
      <span className="relative grid size-4 shrink-0 place-items-center">
        <span className="absolute size-2.5 rounded-full bg-emerald-500/40 motion-safe:animate-ping" />
        <span className="size-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
      </span>
    );
  if (state === "done") return <Icon name="Check" className="size-3.5 shrink-0" />;
  if (state === "fresh")
    return (
      <span className="grid size-4 shrink-0 place-items-center">
        <span className="size-2.5 rounded-full bg-blue-500" />
      </span>
    );
  return (
    <span className={cx("grid size-4 shrink-0 place-items-center rounded-full text-[11px] font-bold leading-none text-white", state === "question" ? "bg-amber-700" : "bg-red-700")}>
      {state === "question" ? "?" : "!"}
    </span>
  );
}

/** The sign at the end of a row. Its meaning is in the hint and for screen
 * readers; a finished chat shows only how long ago that was. */
export function Sign({ state, words, time, count }: { state: State; words: string; time?: string; count?: number }) {
  return (
    <span title={words} className={cx("flex h-5 shrink-0 items-center gap-1 text-xs tabular-nums", TONE[state])}>
      {state === "done" ? <span aria-hidden>{time}</span> : <StateMark state={state} />}
      {count && count > 1 ? <span aria-hidden className="font-medium">{count}</span> : null}
      <span className="sr-only">{words}</span>
    </span>
  );
}

export function chatStatus(thread: Thread, agents: readonly Thread[], now: number): [State, string] {
  const state = stateOf(thread);
  const at = ago(touched(thread), now);
  const when = at === tr("сейчас") ? tr("только что") : tr("{0} назад", at);
  if (state === "question") return [state, tr("Нужен ваш ответ")];
  if (state === "working") return [state, tr("Работает")];
  if (state === "error") return [state, tr("Ошибка, {0}", when)];
  const busy = agents.filter((t) => stateOf(t) === "working").length;
  if (busy > 0) return ["working", tr("Ждёт своих агентов")];
  return state === "fresh" ? [state, tr("Новый ответ, {0}", when)] : [state, tr("Ответил {0}", when)];
}

export const AGENT_WORD: Record<State, string> = {
  question: "есть вопрос",
  error: "ошибка",
  working: "работает",
  fresh: "готово",
  done: "готово",
};

export function HelperMark({ size, emoji }: { size: string; emoji?: string }) {
  if (emoji) return <span className={cx("grid shrink-0 place-items-center bg-foreground/10", size)}>{emoji}</span>;
  return (
    <span className={cx("grid shrink-0 place-items-center bg-foreground text-background", size)}>
      <Icon name="Brain" fallback="Bot" className="size-[55%]" />
    </span>
  );
}

/** The chat that runs agents. Agents wear the robot, it wears the crown. */
export function Crown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className={cx("shrink-0", className ?? "size-3.5")}>
      <path d="M1.5 4.2 5 7l3-4.5L11 7l3.5-2.8L13 12.5H3z" />
    </svg>
  );
}
