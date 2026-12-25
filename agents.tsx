import { plural, tr } from "./lang";
import { useLang } from "./follow";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Markdown,
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_ProviderModelPicker as ProviderModelPicker,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbNavigate,
  useSdk,
  type ExperimentalProviderModelPickerValue as ModelChoice,
  experimental_useProviders as useProviders,
} from "@get-bb/plugin-sdk/app";
import { ago, buildTree, descendants, rank, stateOf, touched, type State, type Thread, type Tree } from "./model";
import { modelName, rememberModel, useModel } from "./models";
import { RouterCard } from "./routercard";
import { AGENT_WORD, Crown, Sign, Tile, chatStatus, cx, dress, focus, useLooks, type Dressed } from "./ui";

const button =
  "h-8 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-foreground bg-foreground/[0.07] hover:bg-foreground/[0.12] disabled:cursor-default disabled:opacity-60";

const REPORTS = [
  ["auto", "Обо всём"],
  ["stuck", "Только если застрял"],
  ["off", "Ни о чём"],
] as const;

/** The model a chat works with. A change is kept by bb and holds from the
 * chat's next step. */
function ModelSetting({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [value, setValue] = useState<ModelChoice | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => {
    sdk.threads.defaultExecutionOptions({ threadId: thread.id }).then(
      (o) => o && setValue({ providerId: thread.providerId, model: o.model, reasoningLevel: o.reasoningLevel, serviceTier: o.serviceTier }),
      () => setNote(tr("Не удалось узнать модель")),
    );
  }, [sdk, thread.id, thread.providerId]);
  useEffect(load, [load]);
  const change = (next: ModelChoice) => {
    if (next.model === value?.model && next.reasoningLevel === value.reasoningLevel) {
      setNote(tr("Скорость меняется только в самом чате"));
      return;
    }
    setValue({ ...next, serviceTier: value?.serviceTier });
    setNote(tr("Сохраняю"));
    sdk.threads.update({ threadId: thread.id, model: next.model, reasoningLevel: next.reasoningLevel }).then(
      () => {
        rememberModel(thread.id, next.model);
        setNote(tr("Сохранено, начнёт действовать со следующего сообщения"));
      },
      () => {
        setNote(tr("Не сохранилось, попробуйте ещё раз"));
        load();
      },
    );
  };
  return (
    <div>
      <div className="flex min-h-8 items-center">
        {value ? (
          <ProviderModelPicker
            value={value}
            onChange={change}
            allowProviderChange={false}
            routing={thread.environment?.id ? { kind: "environment", environmentId: thread.environment.id } : { kind: "project", projectId: thread.projectId }}
          />
        ) : note ? null : (
          <span className="text-xs text-foreground/75">{tr("Загружаю")}</span>
        )}
      </div>
      {note ? <p role="status" className="text-xs text-foreground/75">{note}</p> : null}
    </div>
  );
}

function ReportSetting({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [value, setValue] = useState(thread.parentNotifications);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setValue(thread.parentNotifications);
  }, [thread.parentNotifications]);
  return (
    <div>
      <select
        aria-label={tr("О чём докладывает главному чату")}
        value={value}
        onChange={(e) => {
          const next = e.target.value as typeof value;
          setValue(next);
          setFailed(false);
          sdk.threads.update({ threadId: thread.id, parentNotifications: next }).catch(() => {
            setValue(thread.parentNotifications);
            setFailed(true);
          });
        }}
        className={cx("h-8 cursor-pointer rounded-lg border border-foreground/15 bg-background px-2 text-[13px] text-foreground", focus)}
      >
        {REPORTS.map(([id, label]) => (
          <option key={id} value={id}>
            {tr(label)}
          </option>
        ))}
      </select>
      {failed ? <p role="status" className="text-xs text-foreground/75">{tr("Не сохранилось, попробуйте ещё раз")}</p> : null}
    </div>
  );
}

function StopButton({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [step, setStep] = useState<"idle" | "sure" | "stopping" | "failed">("idle");
  // An unanswered question goes away by itself.
  useEffect(() => {
    if (step !== "sure") return;
    const timer = setTimeout(() => setStep("idle"), 5000);
    return () => clearTimeout(timer);
  }, [step]);
  const words = { idle: tr("Остановить"), sure: tr("Точно остановить?"), stopping: tr("Останавливаю"), failed: tr("Не вышло, ещё раз?") }[step];
  return (
    <button
      type="button"
      disabled={step === "stopping"}
      onClick={() => {
        if (step === "idle") return setStep("sure");
        setStep("stopping");
        sdk.threads.stop({ threadId: thread.id }).then(
          () => setStep("idle"),
          () => setStep("failed"),
        );
      }}
      className={cx(button, focus, step === "sure" && "bg-red-700 text-white hover:bg-red-800")}
    >
      {words}
    </button>
  );
}

function LastWords({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    sdk.threads.output({ threadId: thread.id }).then(
      (r) => live && setText(r.output),
      () => live && setText(null),
    );
    return () => {
      live = false;
    };
  }, [sdk, thread.id, thread.latestAttentionAt, thread.status]);
  return (
    <div className="max-h-72 overflow-y-auto rounded-lg bg-background/70 px-3 py-2 text-sm">
      {text ? <Markdown content={text} /> : <p className="text-xs text-foreground/75">{text === undefined ? tr("Загружаю") : tr("Пока ничего не ответил")}</p>}
    </div>
  );
}

function AgentRow({ thread, now }: { thread: Thread; now: number }) {
  const model = useModel(thread);
  const navigate = useBbNavigate();
  const [open, setOpen] = useState(false);
  const own = stateOf(thread);
  const state: State = own === "fresh" ? "done" : own;
  const at = ago(touched(thread), now);
  const { providers } = useProviders();
  return (
    <li className="border-t border-foreground/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx("flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-foreground/5", focus)}
      >
        <ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === thread.providerId) ?? { id: thread.providerId }} fallback="Bot" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm text-foreground">{thread.displayTitle}</span>
        {model ? <span title={model} className="max-w-40 shrink-0 truncate text-xs text-foreground/75">{modelName(model)}</span> : null}
        <Sign state={state} words={tr(AGENT_WORD[own])} time={at} />
        <Icon
          name="ChevronDown"
          className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="space-y-3 px-3 pb-4 pl-9">
          <div>
            <h4 className="mb-1 text-xs font-medium text-foreground/75">{tr("Последний ответ")}</h4>
            <LastWords thread={thread} />
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <div>
              <h4 className="mb-1 text-xs font-medium text-foreground/75">{tr("Модель и глубина размышлений")}</h4>
              <ModelSetting thread={thread} />
            </div>
            <div>
              <h4 className="mb-1 text-xs font-medium text-foreground/75">{tr("О чём докладывает главному чату")}</h4>
              <ReportSetting thread={thread} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate.toThread(thread.id)} className={cx(button, focus)}>{tr("Открыть чат агента")}</button>
            {state === "working" ? <StopButton thread={thread} /> : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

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

function Team({ main, agents, ws, now, whole }: { main: Thread; agents: Thread[]; ws: Dressed; now: number; whole: boolean }) {
  const navigate = useBbNavigate();
  const [all, setAll] = useState(whole);
  const [state, words] = chatStatus(main, agents, now);
  const live = agents.filter((t) => ["question", "working", "error"].includes(stateOf(t)));
  const shown = all ? agents : live;
  const rest = agents.length - live.length;
  return (
    <section aria-label={main.displayTitle} className="ws-glass rounded-xl p-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
        <Tile ws={ws} size="size-8 rounded-lg text-sm" />
        <div className="min-w-48 flex-1">
          <h3 className="flex items-center gap-1.5 text-[15px] font-semibold leading-5 text-foreground">
            <Crown className="size-4" />
            <button type="button" title={tr("Открыть главный чат")} onClick={() => navigate.toThread(main.id)} className={cx("min-w-0 cursor-pointer truncate rounded text-left underline-offset-2 hover:underline", focus)}>
              {main.displayTitle}
            </button>
          </h3>
          <p className="text-xs text-foreground/80">{ws.name}</p>
        </div>
        <Sign state={state} words={words} time={ago(touched(main), now)} />
        <ModelSetting thread={main} />
      </div>
      <ul>
        {shown.map((t) => (
          <AgentRow key={t.id} thread={t} now={now} />
        ))}
      </ul>
      {rest > 0 ? (
        <div className="border-t border-foreground/10 pt-1">
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={cx("w-full cursor-pointer rounded-lg px-3 py-2.5 text-left text-[13px] text-foreground/80 hover:bg-foreground/5", focus)}
        >
          {all ? tr("Скрыть закончивших") : tr("Показать закончивших: {0}", rest)}
        </button>
        </div>
      ) : null}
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
          agents: descendants(tree, main.id).sort((a, b) => rank(a) - rank(b) || touched(b) - touched(a)),
        }));
      })
      .filter((team) => team.agents.length > 0)
      .sort((a, b) => Number(busy(b.agents) > 0) - Number(busy(a.agents) > 0) || touched(b.main) - touched(a.main));
  }, [threads, projects, looks, lang]);
  const one = subPath ? teams.filter((t) => t.main.id === decodeURIComponent(subPath)) : [];
  const shown = one.length > 0 ? one : teams;
  const working = teams.reduce((n, t) => n + busy(t.agents), 0);

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="mx-auto w-full max-w-[728px] space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-foreground">{working > 0 ? tr("Сейчас {0}", plural(working, "агент работает", "агента работают", "агентов работают")) : tr("Сейчас агенты не работают")}</h2>
            <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">
              <Crown className="mr-1 inline size-3.5 align-[-2px]" />{tr("Главный чат раздаёт задания,")}{" "}<Icon name="Bot" className="mx-0.5 inline size-3.5 align-[-2px]" />{" "}{tr("агенты их делают и докладывают ему. Нажмите на агента, чтобы увидеть ответ и настройки.")}</p>
          </div>
          {one.length > 0 && teams.length > 1 ? (
            <button type="button" onClick={() => navigate.toPluginPanel("agents")} className={cx(button, focus)}>{tr("Показать все чаты")}</button>
          ) : null}
        </div>
        {shown.map(({ main, agents, ws }) => (
          <Team key={`${main.id}:${one.length}`} main={main} agents={agents} ws={ws} now={now} whole={one.length > 0 && busy(agents) === 0} />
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
