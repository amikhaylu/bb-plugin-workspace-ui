/** The team of one main chat: who the agents are, what each does now and what
 * is finished. Made to stay readable with three agents and with a hundred. */
import { getLang, plural, tr } from "./lang";
import { useMemo, useState, type CSSProperties } from "react";
import { AgentDetails } from "./agent";
import { deedNow, lastWords, useCrew, usePulses, type Crew } from "./crewdata";
import { ago, rank, stateOf, touched, type State, type Thread } from "./model";
import { modelName, useModel, useModelsOf } from "./models";
import type { Pulse } from "./pulse";
import { ROLES, ROLE_IDS, roleMany, roleName, taskOf, type RoleId } from "./roles";
import { Now } from "./steps-view";
import { AGENT_WORD, DOT, Sign, StateMark, cx, focus } from "./ui";

/** The drawing alone, in the role's colour or in the colour around it. */
export function RoleIcon({ role, className = "size-4", plain }: { role: RoleId; className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx(!plain && "ws-role", "shrink-0", className)} style={hueOf(role)}>
      <path d={ROLES[role].icon} />
    </svg>
  );
}
const hueOf = (role: RoleId) => ({ "--ws-h": ROLES[role].hue, "--ws-c": role === "worker" ? 0 : 1 }) as CSSProperties;

export function RoleMark({ role, size = "size-8 rounded-[10px]", icon = "size-[18px]" }: { role: RoleId; size?: string; icon?: string }) {
  return (
    <span className={cx("ws-role-plate grid shrink-0 place-items-center", size)} style={hueOf(role)}>
      <RoleIcon role={role} className={icon} />
    </span>
  );
}

export const byState = (a: Thread, b: Thread) => rank(a) - rank(b) || touched(b) - touched(a);
const isLive = (t: Thread) => ["question", "error", "working"].includes(stateOf(t));
const count = (agents: readonly Thread[], state: State) => agents.filter((t) => stateOf(t) === state).length;

/** Who there is, the most numerous first. */
export function rolesOf(agents: readonly Thread[], who: Crew["who"]) {
  const groups = new Map<RoleId, Thread[]>();
  for (const t of agents) {
    const role = who(t);
    if (role) groups.set(role, [...(groups.get(role) ?? []), t]);
  }
  return [...groups].sort(([a, x], [b, y]) => count(y, "working") - count(x, "working") || y.length - x.length || ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b));
}

/** Who is at work and who has finished, as two counts. Not as a part of the
 * whole: a chat calls agents as it goes, so the whole is never known. */
export function Counts({ agents }: { agents: readonly Thread[] }) {
  const working = count(agents, "working");
  const asks = count(agents, "question");
  const broke = count(agents, "error");
  const done = agents.filter((t) => !isLive(t)).length;
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-foreground">
      {working > 0 ? (
        <span className="flex items-center gap-1.5 font-semibold">
          <StateMark state="working" />
          {tr("{0} в работе", working)}
        </span>
      ) : null}
      {asks > 0 ? <span className="text-[13px] font-medium text-amber-800 dark:text-amber-300">{tr("ждут ответа: {0}", asks)}</span> : null}
      {broke > 0 ? <span className="text-[13px] font-medium text-red-800 dark:text-red-300">{tr("с ошибкой: {0}", broke)}</span> : null}
      {done > 0 ? <span className={working > 0 ? "text-[13px] text-foreground/75" : "font-semibold"}>{done === agents.length ? tr("Закончили все: {0}", done) : tr("закончили: {0}", done)}</span> : null}
    </p>
  );
}

function RoleFilter({ groups, picked, pick }: { groups: [RoleId, Thread[]][]; picked: RoleId | null; pick: (role: RoleId | null) => void }) {
  return (
    <ul aria-label={tr("Кто есть в команде")} className="grid grid-cols-[repeat(auto-fill,minmax(156px,1fr))] gap-1">
      {groups.map(([role, own]) => {
        const working = count(own, "working");
        return (
          <li key={role}>
            <button
              type="button"
              aria-pressed={picked === role}
              onClick={() => pick(picked === role ? null : role)}
              className={cx("flex w-full cursor-pointer items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-foreground/5 aria-pressed:bg-foreground/10", focus)}
            >
              <RoleMark role={role} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium leading-[18px] text-foreground">{own.length > 1 ? roleMany(role) : roleName(role)}</span>
                <span className="flex items-center gap-1 text-xs leading-4 text-foreground/75">
                  {own.length}
                  {working > 0 ? (
                    <span className="flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                      <StateMark state="working" />
                      {tr("{0} в работе", working)}
                    </span>
                  ) : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** What the team runs on. Whether the main chat really chooses is seen here. */
function Models({ agents }: { agents: readonly Thread[] }) {
  const models = useModelsOf(agents);
  if (models.length === 0) return null;
  return (
    <ul aria-label={tr("На каких моделях работает команда")} className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-5 text-foreground/80">
      {models.map(([id, n]) => (
        <li key={id} title={id}>
          {modelName(id)} <span className="font-semibold text-foreground">{n}</span>
        </li>
      ))}
    </ul>
  );
}

/** Steps of the agent's own plan, when it keeps one. */
function Plan({ todos }: { todos: NonNullable<Pulse["todos"]> }) {
  return (
    <span title={todos.now ?? undefined} className="flex shrink-0 items-center gap-2 text-xs text-foreground/75">
      <span aria-hidden className="h-1 w-14 overflow-hidden rounded-full bg-foreground/15">
        <span className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${(todos.done / todos.total) * 100}%` }} />
      </span>
      {tr("{0} из {1}", todos.done, todos.total)}
    </span>
  );
}

interface CardProps {
  thread: Thread;
  crew: Crew;
  now: number;
  open: boolean;
  toggle: () => void;
  /** Whose agent it is, where agents of several chats stand together. */
  from?: string;
}

const card = "rounded-xl bg-foreground/[0.035] dark:bg-foreground/[0.06]";

/** An agent at work, waiting or in trouble: the whole of it at a glance. */
function LiveCard({ thread, crew, now, open, toggle, from, pulse }: CardProps & { pulse?: Pulse }) {
  const role = crew.who(thread) ?? "worker";
  const model = useModel(thread);
  const state = stateOf(thread);
  const said = pulse && lastWords(pulse.steps);
  const deed = pulse && state === "working" ? deedNow(pulse.steps) : undefined;
  return (
    <li className={cx(card, open && "@min-[640px]:col-span-2")}>
      <button type="button" aria-expanded={open} onClick={toggle} title={thread.displayTitle} className={cx("flex w-full cursor-pointer items-start gap-3 rounded-xl p-3 text-left hover:bg-foreground/[0.03]", focus)}>
        <RoleMark role={role} size="size-9 rounded-[11px]" icon="size-5" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 truncate text-sm font-semibold leading-5 text-foreground">{roleName(role)}</span>
            {model ? <span title={model} className="min-w-0 shrink truncate text-xs text-foreground/75">{modelName(model)}</span> : null}
            <span className={cx("ml-auto flex shrink-0 items-center gap-1 text-xs", state === "working" ? "text-foreground/75" : "font-medium text-foreground")}>
              <StateMark state={state} />
              {state === "working" ? ago(thread.experimental_statusChangedAt || touched(thread), now) : tr(AGENT_WORD[state])}
              {state === "working" ? <span className="sr-only">{tr(AGENT_WORD[state])}</span> : null}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-[13.5px] leading-5 text-foreground">{taskOf(thread.displayTitle, role)}</span>
          {from ? <span className="block truncate text-xs leading-[18px] text-foreground/75">{from}</span> : null}
          {said ? <span className="mt-1 line-clamp-2 text-[13px] leading-[19px] text-foreground/75">{said}</span> : null}
          {deed || pulse?.todos ? (
            <span className="mt-2 flex items-center gap-3 text-xs text-foreground/75">
              {deed ? <span className="min-w-0 flex-1"><Now step={deed} /></span> : null}
              {pulse?.todos ? <Plan todos={pulse.todos} /> : null}
            </span>
          ) : null}
        </span>
      </button>
      {open ? <AgentDetails thread={thread} role={role} task={crew.task(thread)} setRole={(next) => crew.setRole(thread, next)} /> : null}
    </li>
  );
}

/** A finished one takes a line: who, on what, how long ago. */
function DoneRow({ thread, crew, now, open, toggle, from }: CardProps) {
  const role = crew.who(thread) ?? "worker";
  const own = stateOf(thread);
  const model = useModel(thread);
  const by = model ? modelName(model) : null;
  return (
    <li className={cx(open && card, open && "my-1")}>
      <button type="button" aria-expanded={open} onClick={toggle} title={thread.displayTitle} className={cx("flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-foreground/5", focus)}>
        <RoleMark role={role} size="size-7 rounded-[9px]" icon="size-4" />
        <span className="flex min-w-0 flex-1 flex-col @min-[560px]:flex-row @min-[560px]:items-baseline @min-[560px]:gap-3">
          <span className="flex min-w-0 items-baseline gap-2 @min-[560px]:w-36 @min-[560px]:shrink-0">
            <span className="min-w-0 truncate text-[13px] font-medium leading-[18px] text-foreground">{roleName(role)}</span>
            {by ? <span className="min-w-0 truncate text-xs text-foreground/75 @min-[560px]:hidden">{by}</span> : null}
          </span>
          <span className="min-w-0 truncate text-[13px] leading-[18px] text-foreground/80">{taskOf(thread.displayTitle, role)}</span>
        </span>
        {from ? <span title={from} className="hidden w-44 shrink-0 truncate text-xs text-foreground/75 @min-[720px]:block">{from}</span> : null}
        {by ? <span title={model ?? undefined} className={cx("hidden shrink-0 truncate text-xs text-foreground/75 @min-[560px]:block", from ? "w-24" : "max-w-32")}>{by}</span> : null}
        <Sign state={own === "fresh" ? "done" : own} words={tr(AGENT_WORD[own])} time={ago(touched(thread), now)} />
      </button>
      {open ? <AgentDetails thread={thread} role={role} task={crew.task(thread)} setRole={(next) => crew.setRole(thread, next)} /> : null}
    </li>
  );
}

const heading = "mb-1.5 text-[13px] font-semibold text-foreground";
const FIRST = 12;
const MANY = 12;
/** Those who wait for the user or are in trouble come first, so a cut hides
 * only agents that simply work. */
const CARDS = 12;
const more = "mt-1 h-9 w-full cursor-pointer rounded-xl px-2 text-left text-[13px] text-foreground/80 hover:bg-foreground/5";

/** `folded` keeps the finished ones behind a button: a page of many teams. */
export function CrewBoard({ agents, now, folded = false, from }: { agents: readonly Thread[]; now: number; folded?: boolean; from?: (thread: Thread) => string | undefined }) {
  const crew = useCrew(agents);
  const [picked, pick] = useState<RoleId | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [most, setMost] = useState(folded ? 0 : FIRST);
  const [cards, setCards] = useState(CARDS);
  const groups = rolesOf(agents, crew.who);
  const role = groups.some(([id]) => id === picked) ? picked : null;
  const lang = getLang();
  const shown = useMemo(() => {
    const word = query.trim().toLocaleLowerCase();
    return [...agents].sort(byState).filter((t) => {
      const own = crew.who(t);
      return (!role || own === role) && (!word || `${own ? roleName(own) : ""} ${t.displayTitle}`.toLocaleLowerCase().includes(word));
    });
  }, [agents, crew, role, query, lang]);
  const live = shown.filter(isLive);
  const seen = live.slice(0, cards);
  const pulseOf = usePulses(seen);
  const done = shown.filter((t) => !isLive(t));
  const narrowed = role !== null || query.trim() !== "";
  const visible = narrowed && most < FIRST ? FIRST : most;
  const rest = done.length - visible;
  const props = (thread: Thread) => ({ thread, crew, now, from: from?.(thread), open: open === thread.id, toggle: () => setOpen(open === thread.id ? null : thread.id) });
  return (
    <div className="@container space-y-4">
      <div>
        <Counts agents={agents} />
        {agents.length > 1 && !folded ? <Models agents={agents} /> : null}
      </div>
      {groups.length > 1 ? <RoleFilter groups={groups} picked={role} pick={pick} /> : null}
      {agents.length > MANY ? (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr("Найти агента")}
          aria-label={tr("Найти агента")}
          className={cx("ws-field h-9 w-full rounded-xl px-3 text-sm text-foreground placeholder:text-foreground/75", focus)}
        />
      ) : null}
      {live.length > 0 ? (
        <section>
          <h4 className={heading}>{live.some((t) => stateOf(t) !== "working") ? tr("Сейчас") : tr("Работают сейчас")}</h4>
          <ul className="grid gap-2 @min-[640px]:grid-cols-2">
            {seen.map((t) => (
              <LiveCard key={t.id} {...props(t)} pulse={pulseOf(t)} />
            ))}
          </ul>
          {live.length > seen.length ? (
            <button type="button" onClick={() => setCards(cards + 24)} className={cx(more, focus)}>
              {tr("Показать ещё: {0}", live.length - seen.length)}
            </button>
          ) : null}
        </section>
      ) : null}
      {done.length > 0 ? (
        <section>
          {visible > 0 ? (
            <>
              <h4 className={heading}>{tr("Закончили")}</h4>
              <ul>
                {done.slice(0, visible).map((t) => (
                  <DoneRow key={t.id} {...props(t)} />
                ))}
              </ul>
            </>
          ) : null}
          {rest > 0 || (folded && most > 0) ? (
            <button
              type="button"
              onClick={() => setMost(rest > 0 ? (visible === 0 ? FIRST : visible + 50) : 0)}
              className={cx(more, focus)}
            >
              {rest > 0 ? (visible === 0 ? tr("Показать закончивших: {0}", rest) : tr("Показать ещё: {0}", rest)) : tr("Скрыть закончивших")}
            </button>
          ) : null}
        </section>
      ) : null}
      {shown.length === 0 ? <p className="text-[13px] text-foreground/75">{tr("Такого агента нет")}</p> : null}
    </div>
  );
}

/** Who is in the team, as a row of small signs. */
export function Faces({ agents, crew, most = 6 }: { agents: readonly Thread[]; crew: Crew; most?: number }) {
  const groups = rolesOf(agents, crew.who);
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-1">
      {groups.slice(0, most).map(([role, own]) => (
        <span key={role} title={`${own.length > 1 ? roleMany(role) : roleName(role)}: ${own.length}`}>
          <RoleMark role={role} size="size-6 rounded-lg" icon="size-3.5" />
        </span>
      ))}
      {groups.length > most ? <span className="pl-0.5 text-xs text-foreground/75">+{groups.length - most}</span> : null}
    </span>
  );
}
export const agentsWords = (n: number) => plural(n, "агент", "агента", "агентов");
