import { plural, tr } from "./lang";
import { useLang } from "./follow";
import { useEffect, useMemo, useState } from "react";
import { experimental_Icon as Icon, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";
import { ago, buildTree, descendants, stateOf, touched, type Thread, type Tree } from "./model";
import { RouterCard } from "./routercard";
import { Crown, Sign, Tile, chatStatus, cx, dress, focus, useLooks, type Dressed } from "./ui";
import { button, ModelSetting } from "./agent";
import { byState, CrewBoard } from "./crew";
import { ProjectFilter } from "./projectfilter";
import { useStored } from "./store";

const DAY = 86_400_000;

/** Agents that finished over a day ago, with nothing below them still alive.
 * One in its own copy of the project stays: bb may clear that copy away. */
export function stale(tree: Tree, agents: readonly Thread[], now: number) {
  const old = (t: Thread) => ["done", "fresh"].includes(stateOf(t)) && !t.isPinned && t.environment?.isWorktree !== true && now - touched(t) > DAY;
  return agents.filter((t) => old(t) && descendants(tree, t.id).every(old));
}

/** Moves the long finished agents out of the lists, and back on request. */
function Tidy({ agents }: { agents: readonly Thread[] }) {
  const sdk = useSdk();
  const [busyNow, setBusyNow] = useState(false);
  const [gone, setGone] = useState<string[]>([]);
  const [failed, setFailed] = useState(0);
  const each = async (ids: readonly string[], act: (threadId: string) => Promise<unknown>) => {
    setBusyNow(true);
    const done: string[] = [];
    for (const id of ids) await act(id).then(() => done.push(id), () => undefined);
    setFailed(ids.length - done.length);
    setBusyNow(false);
    return done;
  };
  const left = agents.filter((t) => !gone.includes(t.id));
  if (left.length === 0 && gone.length === 0) return null;
  return (
    <section aria-label={tr("Уборка")} className="ws-glass flex flex-wrap items-center justify-between gap-3 rounded-xl px-[18px] py-3">
      <div className="min-w-56 flex-1 text-sm text-foreground">
        <p role="status" className="font-medium">
          {gone.length > 0 ? tr("В архиве: {0}", plural(gone.length, "агент", "агента", "агентов")) : tr("Давно закончили: {0}", plural(left.length, "агент", "агента", "агентов"))}
        </p>
        <p className="text-xs text-foreground/80">
          {failed > 0 ? tr("Не получилось: {0}. Попробуйте ещё раз.", failed) : gone.length > 0 ? tr("Их переписка сохранилась, поиск её находит.") : tr("Больше дня назад. В архиве они не мешают в списках, а переписка сохранится.")}
        </p>
      </div>
      <button
        type="button"
        disabled={busyNow}
        onClick={() =>
          void (gone.length > 0
            ? each(gone, (threadId) => sdk.threads.unarchive({ threadId })).then((back) => setGone((now) => now.filter((id) => !back.includes(id))))
            : each(left.map((t) => t.id), (threadId) => sdk.threads.archive({ threadId })).then(setGone))
        }
        className={cx(button, focus)}
      >
        {busyNow ? tr("Минутку") : gone.length > 0 ? tr("Вернуть") : tr("Убрать в архив")}
      </button>
    </section>
  );
}

function Team({ main, agents, ws, now, alone }: { main: Thread; agents: Thread[]; ws: Dressed; now: number; alone: boolean }) {
  const navigate = useBbNavigate();
  const [state, words] = chatStatus(main, agents, now);
  return (
    <section aria-label={main.displayTitle} className="ws-glass rounded-xl px-[18px] pb-[18px] pt-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-4">
        <Tile ws={ws} size="size-8 rounded-lg text-sm" />
        <div className="min-w-48 flex-1">
          <h3 className="flex items-center gap-1.5 text-[15px] font-semibold leading-5 text-foreground">
            <Crown className="size-4" />
            <button translate="no" type="button" title={tr("Открыть главный чат")} onClick={() => navigate.toThread(main.id)} className={cx("min-w-0 cursor-pointer truncate rounded text-left underline-offset-2 hover:underline", focus)}>
              {main.displayTitle}
            </button>
          </h3>
          <p translate="no" className="text-xs text-foreground/80">{ws.name}</p>
        </div>
        <Sign state={state} words={words} time={ago(touched(main), now)} />
        <ModelSetting thread={main} />
      </div>
      <CrewBoard agents={agents} now={now} folded={!alone} />
    </section>
  );
}

/** Every main chat with its agents: what each does, what it said last, and the
 * settings bb lets a user change. `subPath` narrows the page to one chat. */
export function AgentsPage({ subPath }: { subPath: string }) {
  const lang = useLang();
  const { threads, projects, status } = useSidebarThreads();
  const { looks } = useLooks();
  const navigate = useBbNavigate();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const teams = useMemo(() => {
    const alive = threads.filter((t) => !t.isArchived && !t.isHidden);
    return dress(projects, looks)
      .flatMap((ws) => {
        const tree = buildTree(alive.filter((t) => t.projectId === ws.project.id));
        return tree.roots.map((main) => ({
          ws,
          main,
          tree,
          agents: descendants(tree, main.id).sort(byState),
        }));
      })
      .filter((team) => team.agents.length > 0)
      .sort((a, b) => Number(busy(b.agents) > 0) - Number(busy(a.agents) > 0) || touched(b.main) - touched(a.main));
  }, [threads, projects, looks, lang]);
  const one = subPath ? teams.filter((t) => t.main.id === decodeURIComponent(subPath)) : [];
  const [together, setTogether] = useStored("agents-together", false);
  const [project, setProject] = useState<string | null>(null);
  const own = teams.flatMap((t) => t.ws).filter((ws, i, all) => all.findIndex((x) => x.project.id === ws.project.id) === i);
  const picked = own.some((ws) => ws.project.id === project) ? project : null;
  const shown = one.length > 0 ? one : teams.filter((t) => !picked || t.ws.project.id === picked);
  const choice = one.length === 0 && teams.length > 1;
  const chatOf = useMemo(() => new Map(teams.flatMap((t) => t.agents.map((a) => [a.id, t.main.displayTitle] as const))), [teams]);
  const all = useMemo(() => shown.flatMap((t) => t.agents), [teams, picked, subPath]);
  const working = teams.reduce((n, t) => n + busy(t.agents), 0);

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="mx-auto w-full max-w-[880px] space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-foreground">{working > 0 ? tr("Сейчас {0}", plural(working, "агент работает", "агента работают", "агентов работают")) : tr("Сейчас агенты не работают")}</h2>
            <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">
              <Crown className="mr-1 inline size-3.5 align-[-2px]" />{tr("Главный чат раздаёт задания,")}{" "}<Icon name="Bot" className="mx-0.5 inline size-3.5 align-[-2px]" />{" "}{tr("агенты их делают и докладывают ему. Нажмите на агента, чтобы увидеть ответ и настройки.")}</p>
          </div>
          {one.length > 0 && teams.length > 1 ? (
            <button type="button" onClick={() => navigate.toPluginPanel("agents")} className={cx(button, focus)}>{tr("Показать все чаты")}</button>
          ) : <button type="button" title={tr("Роли с инструкцией, которые чат может позвать на помощь")} onClick={() => navigate.toPluginPanel("skills", { subPath: "agents" })} className={cx(button, focus)}>{tr("Готовые агенты")}</button>}
        </div>
        {choice ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label={tr("Как показать агентов")} className="flex rounded-full bg-foreground/[0.06] p-0.5">
              {([[false, tr("По чатам")], [true, tr("Все вместе")]] as const).map(([on, name]) => (
                <button key={name} type="button" aria-pressed={together === on} onClick={() => setTogether(on)} className={cx("h-8 cursor-pointer rounded-full px-3.5 text-[13px] text-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:shadow-sm", focus)}>{name}</button>
              ))}
            </div>
            {own.length > 1 ? <ProjectFilter projects={own} count={(id) => teams.filter((t) => !id || t.ws.project.id === id).reduce((n, t) => n + t.agents.length, 0)} picked={picked} pick={setProject} /> : null}
          </div>
        ) : null}
        {choice && together ? (
          <section aria-label={tr("Все вместе")} className="ws-glass rounded-xl p-[18px]">
            <CrewBoard agents={all} now={now} from={(t) => chatOf.get(t.id)} />
          </section>
        ) : shown.map(({ main, agents, ws }) => (
          <Team key={`${main.id}:${one.length}`} main={main} agents={agents} ws={ws} now={now} alone={shown.length === 1} />
        ))}
        {teams.length === 0 && status === "ready" ? (
          <p className="ws-glass rounded-xl p-5 text-sm text-foreground/80">{tr("Агентов пока нет. Попросите чат разделить большую задачу между агентами, и они появятся здесь.")}</p>
        ) : null}
        <Tidy key={subPath} agents={shown.flatMap((t) => stale(t.tree, t.agents, now))} />
        {one.length > 0 ? null : <RouterCard />}
      </div>
    </div>
  );
}

const busy = (agents: readonly Thread[]) => agents.filter((t) => stateOf(t) === "working").length;
