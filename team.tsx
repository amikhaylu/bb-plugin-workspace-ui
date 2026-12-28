/** The agents of the open chat. Above its message field: who works, on what,
 * and what each does now. In the panel beside the chat: the whole team. */
import { useEffect, useMemo, useState } from "react";
import { experimental_Icon as Icon, experimental_useAppPanel as useAppPanel, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useComposer } from "@get-bb/plugin-sdk/app";
import { useLang } from "./follow";
import { tr } from "./lang";
import { ago, buildTree, descendants, stateOf, touched, type Thread } from "./model";
import { agentsWords, byState, CrewBoard, Faces, RoleMark } from "./crew";
import { deedNow, lastWords, useCrew, usePulses } from "./crewdata";
import { modelName, useModel } from "./models";
import type { Pulse } from "./pulse";
import { UnreadNote } from "./keep";
import { RESULTS_TAB, ResultsIcon, useResultsOf } from "./results";
import { roleName, taskOf, type RoleId } from "./roles";
import { Now } from "./steps-view";
import { useStored } from "./store";
import { AGENT_WORD, Crown, StateMark, TONE, cx, focus } from "./ui";

const SHOWN = 4;

/** Everybody who works for this chat, the busy ones first. */
export function useAgentsOf(id: string | null): Thread[] {
  const { threads } = useSidebarThreads();
  return useMemo(() => {
    const main = threads.find((t) => t.id === id);
    if (!main) return [];
    return descendants(buildTree(threads.filter((t) => t.projectId === main.projectId && !t.isArchived && !t.isHidden)), main.id).sort(byState);
  }, [threads, id]);
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export const TEAM_TAB = { id: "team", context: { kind: "thread" }, availability: "fixed" } as const;

export function Team() {
  const lang = useLang();
  const { scope } = useComposer();
  const navigate = useBbNavigate();
  const panel = useAppPanel();
  const [open, setOpen] = useStored("team-open", false);
  const now = useNow();
  const id = scope.kind === "thread" ? scope.threadId : null;
  const agents = useAgentsOf(id);
  const crew = useCrew(agents);
  const live = agents.filter((t) => ["question", "working"].includes(stateOf(t)));
  const pulseOf = usePulses(open ? live.slice(0, SHOWN) : []);
  const made = useResultsOf(id);
  if (!id) return null;
  if (agents.length === 0) return <Belongs id={id} />;
  // As many as the tab shows first: what the chat itself told about.
  const results = made?.filter((f) => f.threads.includes(id)).length || made?.length || 0;
  const working = agents.filter((t) => stateOf(t) === "working").length;
  // Where the chat has no panel of its own, as beside the board, the page opens.
  const all = () => void (panel.openTab({ tab: TEAM_TAB }) || navigate.toPluginPanel("agents", { subPath: id }));
  const busy = live.length > 0;
  const asking = agents.filter((t) => stateOf(t) === "question").length;
  return (
    <section aria-label={tr("Команда этого чата")} translate={lang === "en" ? "no" : undefined} className="ws-team @container relative rounded-2xl p-1">
      <UnreadNote threadId={id} />
      <div className="flex items-center gap-1">
      <button
        type="button"
        aria-expanded={busy ? open : undefined}
        onClick={() => (busy ? setOpen(!open) : all())}
        className={cx("flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-sm text-foreground hover:bg-foreground/5", focus)}
      >
        <span className="shrink-0 font-semibold">{tr("Команда")}</span>
        {/* The rows below say the same, so the faces give way first. */}
        <span className={cx("hidden shrink-0", results > 0 ? "@min-[640px]:flex" : "@min-[420px]:flex")}><Faces agents={agents} crew={crew} /></span>
        {asking > 0 ? <span className={cx("ml-auto flex min-w-0 items-center gap-1.5 text-[13px] font-medium", TONE.question)}><StateMark state="question" /><span className="truncate">{tr("Вопрос у агента: {0}", asking)}</span></span> : null}
        <span className={cx("min-w-0 truncate text-[13px] text-foreground/75", asking === 0 && "ml-auto")}>{working > 0 ? tr("{0} в работе, всего {1}", working, agents.length) : asking > 0 ? agentsWords(agents.length) : tr("{0}, все закончили", agentsWords(agents.length))}</span>
        <Icon name={busy ? "ChevronDown" : "ChevronRight"} className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", busy && open && "rotate-180")} />
      </button>
      {results > 0 ? (
        <button
          type="button"
          title={tr("Результаты этого чата")}
          onClick={() => void (panel.openTab({ tab: RESULTS_TAB }) || navigate.toPluginPanel("results"))}
          className={cx("flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium text-foreground hover:bg-foreground/5", focus)}
        >
          <ResultsIcon className="size-4 text-foreground/75" />
          <span className="hidden @min-[480px]:inline">{tr("Результаты")}</span>
          <span className="text-foreground/75">{results}</span>
        </button>
      ) : null}
      </div>
      {busy && open ? (
        <ul>
          {live.slice(0, SHOWN).map((t) => (
            <Member key={t.id} thread={t} role={crew.who(t)} pulse={pulseOf(t)} now={now} />
          ))}
          <li>
            <button type="button" onClick={all} className={cx("flex h-8 w-full cursor-pointer items-center rounded-xl px-2.5 pl-[52px] text-left text-[13px] font-medium text-foreground hover:bg-foreground/5", focus)}>
              {tr("Вся команда: {0}", agentsWords(agents.length))}
            </button>
          </li>
        </ul>
      ) : null}
    </section>
  );
}

/** An agent's chat looks like any other: this says whose it is and leads there. */
function Belongs({ id }: { id: string }) {
  const { threads } = useSidebarThreads();
  const navigate = useBbNavigate();
  const parent = threads.find((t) => t.id === id)?.parentThreadId;
  const main = parent ? threads.find((t) => t.id === parent && !t.isHidden) : undefined;
  if (!main) return null;
  return (
    <div className="ws-team relative rounded-2xl p-1">
      <button type="button" title={tr("Открыть главный чат")} onClick={() => navigate.toThread(main.id)} className={cx("flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-sm text-foreground hover:bg-foreground/5", focus)}>
        <Icon name="ArrowLeft" className="size-4 shrink-0 text-foreground/75" />
        <Crown className="size-4 shrink-0" />
        <span className="shrink-0 text-foreground/80">{tr("Это агент чата")}</span>
        <span translate="no" className="min-w-0 truncate font-medium">{main.displayTitle}</span>
      </button>
    </div>
  );
}

function Member({ thread, role, pulse, now }: { thread: Thread; role: RoleId | null; pulse?: Pulse; now: number }) {
  const navigate = useBbNavigate();
  const state = stateOf(thread);
  const said = pulse && lastWords(pulse.steps);
  const deed = pulse && deedNow(pulse.steps);
  const model = useModel(thread);
  return (
    <li>
      <button type="button" title={[thread.displayTitle, said].filter(Boolean).join("\n")} onClick={() => navigate.toThread(thread.id)} className={cx("flex w-full cursor-pointer items-start gap-3 rounded-xl px-2.5 py-1.5 text-left text-foreground hover:bg-foreground/5", focus)}>
        <RoleMark role={role ?? "worker"} size="mt-0.5 size-[30px] rounded-[9px]" icon="size-4" />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline gap-2">
            {role ? <span className="shrink-0 text-[13.5px] font-semibold leading-5">{roleName(role)}</span> : null}
            <span translate="no" className="min-w-0 truncate text-[13.5px] leading-5">{role ? taskOf(thread.displayTitle, role) : thread.displayTitle}</span>
          </span>
          <span className="flex min-w-0 text-[13px] leading-[18px] text-foreground/75">
            {model ? <span title={model} className="shrink-0 whitespace-pre"><span className="font-medium text-foreground/90">{modelName(model)}</span>{" · "}</span> : null}
            <span className="min-w-0 flex-1 truncate">{state === "question" ? tr("Ждёт вашего ответа") : said ? said : deed ? <Now step={deed} /> : tr("Начинает")}</span>
          </span>
        </span>
        <span className="flex h-5 shrink-0 items-center gap-1 text-xs text-foreground/75">
          <StateMark state={state} />
          <span className="sr-only">{tr(AGENT_WORD[state])}</span>
          {ago(thread.experimental_statusChangedAt || touched(thread), now)}
        </span>
      </button>
    </li>
  );
}

/** The tab beside the main chat. Chats without agents do not have it. */
export function TeamTab({ threadId }: { threadId: string }) {
  const lang = useLang();
  const now = useNow();
  const agents = useAgentsOf(threadId);
  return (
    <div className="h-full overflow-y-auto px-4 py-4" translate={lang === "en" ? "no" : undefined}>
      {agents.length > 0 ? <CrewBoard agents={agents} now={now} /> : <p className="text-sm text-foreground/80">{tr("У этого чата пока нет агентов.")}</p>}
    </div>
  );
}
export const useHasTeam = ({ threadId }: { threadId: string }) => useAgentsOf(threadId).length > 0;
