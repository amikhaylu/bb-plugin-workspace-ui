/** The start page under bb's composer: the chats by what they need, the
 * projects, and how much of the models' limits is left. */
import { useEffect, useState } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRpc, type PluginHomepageSectionProps } from "@get-bb/plugin-sdk/app";
import { AddProject, useAddProject } from "./addproject";
import { useCalmPage } from "./corner";
import { useLang } from "./follow";
import { LANES, laneName, useItems, type Item, type Lane } from "./items";
import { locale, plural, tr } from "./lang";
import { ago, stateOf, touched } from "./model";
import { modelName } from "./modelname";
import { FreshResults } from "./results";
import type { CatalogProvider } from "./router";
import type { rpcContract } from "./server";
import { Sign, StateMark, Tile, cx, focus, iconButton, nameBeside, type Dressed } from "./ui";

const SHOWN = 6;
const SIGN = { waits: "question", works: "working", news: "fresh" } as const;
const quiet = "cursor-pointer rounded-lg text-xs text-foreground hover:bg-foreground/5";

export function Home({ projectId }: PluginHomepageSectionProps) {
  const lang = useLang();
  const { items, list, now, status } = useItems();
  useCalmPage();
  if (status !== "ready") return null;
  if (items.length === 0)
    return <p className="px-1 text-sm text-foreground/80">{tr("Опишите задачу своими словами и отправьте. Чат появится слева, а здесь будет видно, что с ним происходит.")}</p>;
  return (
    <div className="ws-dash @container" translate={lang === "en" ? "no" : undefined}>
      <div className="grid gap-4 @min-[760px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Chats items={items} now={now} projectId={projectId} />
        <Projects items={items} list={list} />
      </div>
      <FreshResults />
      <Limits />
    </div>
  );
}

/** One list at a time: the tab with something to do opens first. */
function Chats({ items, now, projectId }: { items: Item[]; now: number; projectId: string | null }) {
  const navigate = useBbNavigate();
  const [picked, setPicked] = useState<Lane | null>(null);
  const on = (lane: Lane) => items.filter((i) => i.lane === lane && (lane !== "done" || !projectId || i.ws.project.id === projectId));
  const open = picked ?? LANES.find(([lane]) => on(lane).length > 0)?.[0] ?? "done";
  const shown = on(open);
  // A short list leaves room to go on with something recent.
  const rest = open === "done" ? [] : on("done").slice(0, Math.max(0, SHOWN - 1 - shown.length));
  return (
    <section aria-label={tr("Чаты")} className="ws-glass rounded-2xl p-2">
      <div role="tablist" aria-label={tr("Чаты")} className="flex flex-wrap gap-1 p-1">
        {LANES.map(([lane]) => {
          const count = on(lane).length;
          return (
            <button
              key={lane}
              type="button"
              role="tab"
              aria-selected={open === lane}
              onClick={() => setPicked(lane)}
              className={cx("flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-foreground", focus, open === lane ? "ws-active font-semibold" : "hover:bg-foreground/5")}
            >
              {lane === "done" ? tr("Недавние") : laneName(lane)}
              {lane !== "done" && count > 0 ? <span className="text-foreground/80">{count}</span> : null}
            </button>
          );
        })}
      </div>
      <ul role="tabpanel" aria-label={open === "done" ? tr("Недавние") : laneName(open)}>
        {shown.slice(0, SHOWN).map((item) => <Row key={item.thread.id} item={item} now={now} />)}
        {shown.length === 0 ? <li className="px-3 py-6 text-center text-sm text-foreground/80">{tr("Здесь пусто")}</li> : null}
      </ul>
      {rest.length > 0 ? (
        <>
          <h3 className="px-2.5 pb-1 pt-3 text-xs font-medium text-foreground/80">{tr("Недавние")}</h3>
          <ul>{rest.map((item) => <Row key={item.thread.id} item={item} now={now} />)}</ul>
        </>
      ) : null}
      {shown.length > SHOWN ? (
        <button type="button" onClick={() => navigate.toPluginPanel("workspace")} className={cx(quiet, "w-full px-3 py-2 text-left", focus)}>
          {tr("Ещё {0} на доске", shown.length - SHOWN)}
        </button>
      ) : null}
    </section>
  );
}

function Row({ item: { thread, target, ws, state, words }, now }: { item: Item; now: number }) {
  const navigate = useBbNavigate();
  return (
    <li>
      <button
        type="button"
        title={thread.displayTitle}
        onClick={() => navigate.toThread(target.id)}
        className={cx("flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-foreground/5", focus)}
      >
        <Tile ws={ws} size="size-8 rounded-lg text-sm" />
        <span className="min-w-0 flex-1">
          <span translate="no" className="block truncate text-sm font-medium leading-5 text-foreground">{thread.displayTitle}</span>
          <span translate="no" className="block truncate text-xs leading-4 text-foreground/80">{ws.name}</span>
        </span>
        <Sign state={state} words={words} time={ago(touched(thread), now)} />
      </button>
    </li>
  );
}

function Projects({ items, list }: { items: Item[]; list: Dressed[] }) {
  const navigate = useBbNavigate();
  const adding = useAddProject();
  const agents = items.flatMap((i) => i.agents).filter((t) => stateOf(t) === "working").length;
  return (
    <section aria-label={tr("Проекты")} className="ws-glass rounded-2xl p-2">
      <div className="flex h-10 items-center justify-between gap-2 pl-2.5 pr-1">
        <h3 className="text-sm font-semibold text-foreground">{tr("Проекты")}</h3>
        <button type="button" onClick={() => navigate.toPluginPanel("workspace")} className={cx(quiet, "flex h-8 items-center gap-1 px-2.5", focus)}>
          {tr("Открыть доску")}
          <Icon name="ChevronRight" fallback="ArrowRight" className="size-3.5" />
        </button>
      </div>
      <ul className="max-h-[312px] overflow-y-auto">
        {list.map((ws) => {
          const own = items.filter((i) => i.ws.project.id === ws.project.id);
          return (
            <li key={ws.project.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate.toPluginPanel("workspace", { subPath: `p/${ws.project.id}` })}
                className={cx("flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-foreground/5", focus)}
              >
                <Tile ws={ws} size="size-8 rounded-lg text-sm" />
                <span className="min-w-0 flex-1">
                  <span translate="no" className="block truncate text-sm font-medium leading-5 text-foreground">{nameBeside(ws)}</span>
                  <span className="block truncate text-xs leading-4 text-foreground/80">{plural(own.length, "чат", "чата", "чатов")}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {(["waits", "works", "news"] as const).map((lane) => {
                    const count = own.filter((i) => i.lane === lane).length;
                    return count > 0 ? (
                      <span key={lane} title={`${laneName(lane)}: ${count}`} className="flex items-center gap-1 text-xs text-foreground">
                        <StateMark state={SIGN[lane]} />
                        <span aria-hidden>{count}</span>
                        <span className="sr-only">{`${laneName(lane)}: ${count}`}</span>
                      </span>
                    ) : null;
                  })}
                </span>
              </button>
              <NewChat ws={ws} />
            </li>
          );
        })}
      </ul>
      <AddProject adding={adding} className="px-1" />
      <button type="button" onClick={() => navigate.toPluginPanel("agents")} className={cx(quiet, "flex w-full items-center gap-2 px-3 py-2 text-left", focus)}>
        <Icon name="Bot" className="size-4" />
        <span className="flex-1">{agents > 0 ? tr("Сейчас {0}", plural(agents, "агент работает", "агента работают", "агентов работают")) : tr("Сейчас агенты не работают")}</span>
        <Icon name="ChevronRight" fallback="ArrowRight" className="size-3.5" />
      </button>
    </section>
  );
}

export function NewChat({ ws }: { ws: Dressed }) {
  const navigate = useBbNavigate();
  const words = tr("Новый чат в «{0}»", ws.name);
  return (
    <button type="button" aria-label={words} title={words} onClick={() => navigate.toCompose({ projectId: ws.project.id, focusPrompt: true })} className={cx(iconButton, "size-8")}>
      <Icon name="Plus" className="size-4" />
    </button>
  );
}

/** How much of each provider's limit is used. Nothing is said of the account. */
function Limits() {
  const rpc = useRpc<typeof rpcContract>();
  const [all, setAll] = useState<CatalogProvider[]>([]);
  useEffect(() => {
    let here = true;
    rpc.call("router_catalog", null).then((got) => here && setAll(got), () => undefined);
    return () => void (here = false);
  }, [rpc]);
  const known = all.flatMap((p) => p.limits.map((l, i) => ({ ...l, key: `${p.id}:${i}`, name: l.model ? `${p.name}, ${modelName(l.model)}` : p.name })));
  if (known.length === 0) return null;
  return (
    <section aria-label={tr("Лимиты моделей")} className="ws-glass mt-4 rounded-2xl px-4 py-3.5">
      <h3 className="text-sm font-semibold text-foreground">{tr("Лимиты моделей")}</h3>
      <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-6 gap-y-3">
        {known.map((l) => {
          const used = Math.min(100, Math.round(l.used));
          return (
            <div key={l.key}>
              <p className="flex justify-between gap-2 text-xs text-foreground">
                <span className="truncate font-medium">{l.name}</span>
                <span className="shrink-0">{tr("занято {0}%", used)}</span>
              </p>
              <div role="progressbar" aria-label={l.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/12">
                <div className={cx("h-full rounded-full", used >= 90 ? "bg-red-500" : used >= 75 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${used}%` }} />
              </div>
              {l.resetsAt ? <p className="mt-1 text-xs text-foreground/80">{tr("Обновится {0}", new Date(l.resetsAt).toLocaleDateString(locale(), { day: "numeric", month: "long" }))}</p> : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
