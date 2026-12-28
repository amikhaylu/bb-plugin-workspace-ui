/** Pieces shared by the panel, the tabs and the agents page. */
import { tr } from "./lang";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { experimental_Icon as Icon, useRealtime, useRpc, type PluginSidebarProject } from "@get-bb/plugin-sdk/app";
import { arrange, EMPTY, type Board } from "./board";
import { COLORS } from "./colors";
import { ago, isNew, stateOf, touched, type State, type Thread } from "./model";
import type { Look, Looks, rpcContract } from "./server";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Something the server keeps for all windows. A request that did not get
 * through is made again: nothing at all must not pass for the answer. `put`
 * shows the user's own change at once, and an answer that was on its way
 * before it is kept does not take it back. */
function useKept<T>(ask: () => Promise<T>, channel: string, empty: T) {
  const [value, setValue] = useState(empty);
  const [turn, setTurn] = useState(0);
  const load = useCallback(() => setTurn((n) => n + 1), []);
  const changes = useRef({ made: 0, saving: 0, missed: false });
  const put = useCallback(
    (next: T | ((now: T) => T), kept: Promise<T>) => {
      const all = changes.current;
      const mine = ++all.made;
      all.saving++;
      setValue(next);
      const over = (then: () => void) => {
        all.saving--;
        if (mine === all.made) then();
        if (all.saving === 0 && all.missed) (all.missed = false), load();
      };
      kept.then((made) => over(() => setValue(() => made)), () => over(load));
    },
    [load],
  );
  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (wait: number) => {
      const { made } = changes.current;
      void ask().then(
        (found) => {
          if (!here) return;
          if (changes.current.saving > 0) changes.current.missed = true;
          else if (made !== changes.current.made) load();
          else setValue(() => found);
        },
        () => here && (timer = setTimeout(() => go(Math.min(wait * 2, 60_000)), wait)),
      );
    };
    go(1_000);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [ask, turn, load]);
  useRealtime(channel, load);
  return { value, put };
}

export function useLooks() {
  const rpc = useRpc<typeof rpcContract>();
  const { value: looks, put } = useKept<Looks>(useCallback(() => rpc.call("looks_get", null), [rpc]), "looks", NO_LOOKS);
  const save = useCallback(
    (projectId: string, look: Look) => put((now) => ({ ...now, [projectId]: look }), rpc.call("looks_set", { projectId, look })),
    [rpc, put],
  );
  return { looks, save };
}
const NO_LOOKS: Looks = {};

/** The user's order and groups of projects, shared by all windows. */
export function useBoard(projects: readonly PluginSidebarProject[]) {
  const rpc = useRpc<typeof rpcContract>();
  const { value: kept, put } = useKept<Board>(useCallback(() => rpc.call("board_get", null), [rpc]), "board", EMPTY);
  const board = useMemo(() => arrange(kept, dress(projects, NO_LOOKS).map((d) => d.project.id), projects.find((p) => p.isPersonal)?.id), [kept, projects]);
  const seen = useRef(board);
  seen.current = board;
  const save = useCallback(
    (next: Board) => {
      const before = seen.current;
      seen.current = next;
      // The server puts the change to what other windows have done meanwhile.
      put(next, rpc.call("board_set", { seen: before, next }));
    },
    [rpc, put],
  );
  return { board, save };
}

/** The one chat that looks after all projects. */
export function useHelper() {
  const rpc = useRpc<typeof rpcContract>();
  const { value: id, put } = useKept<string | null>(useCallback(() => rpc.call("helper_get", null).then((r) => r.threadId), [rpc]), "helper", null);
  const open = useCallback(async () => {
    const { threadId } = await rpc.call("helper_open", null);
    put(threadId, Promise.resolve(threadId));
    return threadId;
  }, [rpc, put]);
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
      style={{ background: face ? `color-mix(in oklab, ${ws.color} var(--ws-chip-k, 24%), var(--ws-chip, var(--background)))` : ws.color, color: "#fff" }}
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
    <span title={words} className={cx("flex h-5 shrink-0 items-center gap-1 text-xs", TONE[state])}>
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
  if (state === "fresh") return [state, tr("Новый ответ, {0}", when)];
  const fresh = agents.filter(isNew).length;
  return fresh > 0 ? ["fresh", tr("Новое у агентов: {0}", fresh)] : [state, tr("Ответил {0}", when)];
}

export const AGENT_WORD: Record<State, string> = {
  question: "есть вопрос",
  error: "ошибка",
  working: "работает",
  fresh: "готово, не прочитано",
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

export interface Deed {
  icon: ComponentProps<typeof Icon>["name"];
  words: string;
  run: () => void;
}
/** Three dots and, under them, what can be done here, in words. */
export function Menu({ label, deeds, button, size = "size-7" }: { label: string; deeds: Deed[]; button?: RefObject<HTMLButtonElement | null>; size?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const own = useRef<HTMLButtonElement>(null);
  const dots = button ?? own;
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    box.current?.querySelector("[role=menu]")?.scrollIntoView?.({ block: "nearest" });
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape" || e.key === "Tab") {
      e.stopPropagation();
      setOpen(false);
      dots.current?.focus();
    }
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const all = Array.from(box.current!.querySelectorAll<HTMLElement>("[role=menuitem]"));
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <span ref={box} onKeyDown={keys} className="relative grid shrink-0">
      <button ref={dots} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)} className={cx(iconButton, size, open && "bg-foreground/10 text-foreground")}>
        <Icon name="MoreHorizontal" className="size-4" />
      </button>
      {open ? (
        <span role="menu" aria-label={label} className="ws-menu absolute right-0 top-full z-30 mt-1 block w-max min-w-44 max-w-[236px] rounded-xl p-1">
          {deeds.map((deed) => (
            <button
              key={deed.words}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                // Before the deed: what it opens may take the keyboard itself.
                dots.current?.focus();
                deed.run();
              }}
              className="flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-left text-[13px] leading-[1.3] text-foreground outline-none hover:bg-foreground/7 focus-visible:bg-foreground/7"
            >
              <Icon name={deed.icon} className="size-4 shrink-0 text-foreground/80" />
              {deed.words}
            </button>
          ))}
        </span>
      ) : null}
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

const Knob = ({ on }: { on: boolean }) => (
  <span aria-hidden className={cx("flex h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors duration-150 motion-reduce:transition-none", on ? "bg-emerald-700 dark:bg-emerald-600" : "bg-foreground/30")}>
    <span className={cx("size-4 rounded-full bg-white shadow-sm transition-transform duration-150 motion-reduce:transition-none", on && "translate-x-4")} />
  </span>
);

/** On or off, where the words stand elsewhere in the row. */
export const Switch = ({ on, set, name }: { on: boolean; set: (on: boolean) => void; name: string }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={name} title={name} onClick={() => set(!on)} className={cx("grid h-7 shrink-0 cursor-pointer place-items-center rounded-full px-0.5", focus)}>
    <Knob on={on} />
  </button>
);

/** A choice of yes or no with its words beside it. */
export function Toggle({ on, set, name, about, disabled }: { on: boolean; set: (on: boolean) => void; name: string; about?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => set(!on)} className={cx("flex w-full cursor-pointer items-start gap-3 rounded-xl p-2 text-left hover:bg-foreground/5 disabled:cursor-default disabled:opacity-60", focus)}>
      <span className="mt-0.5"><Knob on={on} /></span>
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-6 text-foreground">{name}</span>
        {about ? <span className="block max-w-prose text-pretty text-xs leading-[1.45] text-foreground/80">{about}</span> : null}
      </span>
    </button>
  );
}
