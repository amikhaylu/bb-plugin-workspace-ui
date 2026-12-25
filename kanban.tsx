/** The board: a column for every project, or one project by what its chats
 * need. A chat opens beside the board, so the board stays in view. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ThreadChat,
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadActionsContextMenu as ThreadContextMenu,
  experimental_ThreadActionsMenu as ThreadMenu,
  experimental_useProviders as useProviders,
  useBbNavigate,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { colorOf } from "./look";
import { LANES, laneName, useItems, type Item } from "./items";
import { plural, tr } from "./lang";
import { ago, touched, type Thread } from "./model";
import { modelName, useModel } from "./models";
import { useStored } from "./store";
import { Crown, Sign, StateMark, Tile, cx, focus, groupStyle, iconButton, nameBeside, type Dressed } from "./ui";

const FEW = 8;
const tab = "flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[13px] text-foreground";
const tinted = (color: string) => ({ "--ws-lane": color }) as CSSProperties;

export function Kanban({ projectId }: { projectId: string | null }) {
  const { items, list, board, now, status } = useItems();
  const [view, setView] = useStored<"board" | "list">("board-view", "board");
  const [openId, setOpenId] = useState<string | null>(null);
  const navigate = useBbNavigate();
  if (status !== "ready") return null;
  const here = list.find((ws) => ws.project.id === projectId);
  const all = items.flatMap((i) => [i.thread, ...i.agents].map((thread) => ({ thread, ws: i.ws })));
  const open = all.find((o) => o.thread.id === openId);
  const shared: Shared = { now, openId: open?.thread.id ?? null, open: (id) => setOpenId((was) => (was === id ? null : id)), menu: setOpenId };
  const to = (id: string | null) => navigate.toPluginPanel("workspace", id ? { subPath: `p/${id}` } : undefined);
  const shown = here ? items.filter((i) => i.ws.project.id === here.project.id) : items;
  const columnOf = (id: string) => {
    const ws = list.find((w) => w.project.id === id);
    return ws ? <ProjectColumn key={id} ws={ws} items={items.filter((i) => i.ws.project.id === id)} shared={shared} pick={() => to(id)} /> : null;
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-4 pb-3 md:px-5">
        <nav aria-label={tr("Проекты")} className="ws-glass flex min-w-0 gap-0.5 overflow-x-auto rounded-xl p-1 [scrollbar-width:none]">
          <button type="button" aria-current={here ? undefined : "page"} onClick={() => to(null)} className={cx(tab, focus, here ? "hover:bg-foreground/5" : "ws-active font-semibold")}>
            {tr("Все проекты")}
          </button>
          {list.map((ws) => (
            <button key={ws.project.id} type="button" aria-current={ws === here ? "page" : undefined} onClick={() => to(ws.project.id)} className={cx(tab, focus, ws === here ? "ws-active font-semibold" : "hover:bg-foreground/5")}>
              <Tile ws={ws} size="size-5 rounded-md text-[11px]" />
              {nameBeside(ws)}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <div role="group" aria-label={tr("Вид")} className="ws-glass flex gap-0.5 rounded-xl p-1">
            {(["board", "list"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx(tab, focus, view === v ? "ws-active font-semibold" : "hover:bg-foreground/5")}>
                {v === "board" ? tr("Доска") : tr("Список")}
              </button>
            ))}
          </div>
          <button type="button" aria-label={tr("Настройки")} title={tr("Настройки")} onClick={() => navigate.toPluginPanel("workspace", { subPath: "look" })} className={cx("ws-glass grid size-10 cursor-pointer place-items-center rounded-xl text-foreground hover:bg-foreground/5", focus)}>
            <Icon name="Settings" className="size-4" />
          </button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 gap-3 px-4 pb-4 md:px-5 md:pb-5">
        <div className="min-w-0 flex-1 overflow-auto rounded-2xl">
          {view === "list" ? (
            <List list={here ? [here] : list} items={shown} shared={shared} />
          ) : here ? (
            <div className="flex h-full gap-3">
              {LANES.map(([lane]) => (
                <Column key={lane} title={laneName(lane)} color={here.color} items={shown.filter((i) => i.lane === lane)} shared={shared} className="min-w-[232px] flex-1" foot={lane === "works" ? <StartChat ws={here} /> : null}>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{laneName(lane)}</span>
                </Column>
              ))}
            </div>
          ) : (
            <div className="flex h-full w-max gap-3">
              {board.groups.filter((g) => g.projects.length > 0).map((g) => (
                <Shelf key={g.id} name={g.name} color={colorOf(g.look ?? {})}>{g.projects.map(columnOf)}</Shelf>
              ))}
              {board.loose.length > 0 ? <Shelf name={board.groups.length > 0 ? tr("Без группы") : null}>{board.loose.map(columnOf)}</Shelf> : null}
            </div>
          )}
        </div>
        {open ? <ChatPane key={open.thread.id} thread={open.thread} ws={open.ws} close={() => setOpenId(null)} /> : null}
      </div>
    </div>
  );
}

interface Shared {
  now: number;
  openId: string | null;
  open: (id: string) => void;
  menu: (id: string) => void;
}

/** A group of projects: its name over its columns. */
function Shelf({ name, color, children }: { name: string | null; color?: string; children: ReactNode }) {
  return (
    <section aria-label={name ?? tr("Проекты")} style={color ? groupStyle(color) : undefined} className={cx("flex max-h-full min-h-0 flex-col self-start rounded-2xl p-2", color && "ws-group")}>
      {name ? (
        <h3 className="sticky left-0 h-7 w-fit shrink-0 px-1.5 text-sm font-semibold text-foreground">
          {name}
        </h3>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-3">{children}</div>
    </section>
  );
}

function Column(props: { title: string; color: string; items: Item[]; shared: Shared; className: string; children: ReactNode; foot?: ReactNode }) {
  const [more, setMore] = useState(false);
  const { items, shared } = props;
  const shown = more ? items : items.slice(0, FEW);
  return (
    <section aria-label={props.title} style={tinted(props.color)} className={cx("ws-lane flex max-h-full min-h-0 flex-col self-start rounded-2xl", props.className)}>
      <header className="flex h-12 shrink-0 items-center gap-2 pl-3 pr-2">
        {props.children}
        <span aria-hidden className="shrink-0 text-xs tabular-nums text-foreground/80">{items.length}</span>
      </header>
      <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto px-2 pb-2 pt-0.5 [scrollbar-width:thin]">
        {shown.map((item) => <Card key={item.thread.id} item={item} shared={shared} />)}
        {items.length === 0 && !props.foot ? <li className="px-2 py-6 text-center text-xs text-foreground/80">{tr("Здесь пусто")}</li> : null}
        {items.length > FEW ? (
          <li>
            <button type="button" onClick={() => setMore(!more)} className={cx("w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-foreground/5", focus)}>
              {more ? tr("Свернуть") : tr("Показать ещё {0}", items.length - FEW)}
            </button>
          </li>
        ) : null}
        {props.foot ? <li>{props.foot}</li> : null}
      </ul>
    </section>
  );
}

function ProjectColumn({ ws, items, shared, pick }: { ws: Dressed; items: Item[]; shared: Shared; pick: () => void }) {
  // What waits comes first, then what runs, then the rest by time.
  const order = LANES.map(([lane]) => lane);
  const sorted = [...items].sort((a, b) => order.indexOf(a.lane) - order.indexOf(b.lane));
  return (
    <Column title={ws.name} color={ws.color} items={sorted} shared={shared} className="w-[280px]" foot={<StartChat ws={ws} />}>
      <button type="button" onClick={pick} title={tr("Открыть проект «{0}»", ws.name)} className={cx("-ml-1 flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1 text-left hover:bg-foreground/5", focus)}>
        <Tile ws={ws} size="size-7 rounded-lg text-xs" />
        <span className="min-w-0 truncate text-sm font-semibold text-foreground">{nameBeside(ws)}</span>
      </button>
    </Column>
  );
}

function StartChat({ ws }: { ws: Dressed }) {
  const navigate = useBbNavigate();
  return (
    <button type="button" aria-label={tr("Новый чат в «{0}»", ws.name)} onClick={() => navigate.toCompose({ projectId: ws.project.id, focusPrompt: true })} className={cx("flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 text-[13px] text-foreground hover:bg-foreground/5", focus)}>
      <Icon name="Plus" className="size-4" />
      {tr("Новый чат")}
    </button>
  );
}

function Menu({ thread, rename }: { thread: Thread; rename: () => void }) {
  return (
    <ThreadMenu
      thread={thread}
      requestRename={rename}
      align="end"
      trigger={(trigger) => (
        <button {...trigger} type="button" aria-label={tr("Действия: {0}", thread.displayTitle)} title={tr("Меню этого чата")} className={cx(trigger.className, iconButton, "size-7 text-foreground")}>
          <Icon name="MoreHorizontal" className="size-4" />
        </button>
      )}
    />
  );
}

function Rename({ thread, done }: { thread: Thread; done: () => void }) {
  const sdk = useSdk();
  const [name, setName] = useState(thread.displayTitle);
  const over = useRef(false);
  const finish = (keep: boolean) => {
    if (over.current) return;
    over.current = true;
    const next = name.trim();
    if (keep && next && next !== thread.displayTitle) void sdk.threads.update({ threadId: thread.id, title: next }).catch(() => undefined);
    done();
  };
  return (
    <input
      autoFocus
      aria-label={tr("Название чата")}
      value={name}
      onChange={(e) => setName(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") {
          e.stopPropagation();
          finish(false);
        }
      }}
      className={cx("h-9 w-full rounded-lg bg-background px-2 text-sm text-foreground ring-1 ring-foreground/20", focus)}
    />
  );
}

function Card({ item, shared }: { item: Item; shared: Shared }) {
  const { thread, target, agents, ready } = item;
  const [renaming, setRenaming] = useState(false);
  const { providers } = useProviders();
  const model = useModel(thread);
  const on = shared.openId === target.id || shared.openId === thread.id;
  if (renaming) return <li><Rename thread={thread} done={() => setRenaming(false)} /></li>;
  const rename = () => setRenaming(true);
  return (
    <li className="group/card relative">
      <ThreadContextMenu thread={thread} requestRename={rename}>
        <button type="button" data-card={thread.id} aria-pressed={on} title={thread.displayTitle} onClick={() => shared.open(target.id)} className={cx("ws-card block w-full cursor-pointer rounded-xl p-3 text-left", focus, on && "ws-card-on")}>
          <span className="flex items-start gap-2">
            <span className={cx("line-clamp-3 min-w-0 flex-1 text-sm leading-[1.4] text-foreground", item.lane === "done" ? "font-normal" : "font-medium")}>
              {agents.length > 0 ? <Crown className="mb-0.5 mr-1 inline size-3.5" /> : null}
              {thread.displayTitle}
            </span>
            {item.state === "done" ? null : <Sign state={item.state} words={item.words} />}
          </span>
          {item.lane === "waits" || item.lane === "news" ? <Said thread={target} /> : null}
          {agents.length > 0 ? (
            <span className="mt-2.5 block">
              <span className="flex justify-between text-xs text-foreground/80">
                <span>{tr("Агенты")}</span>
                <span className="tabular-nums">{tr("{0} из {1}", ready, agents.length)}</span>
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-foreground/12">
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(ready / agents.length) * 100}%` }} />
              </span>
            </span>
          ) : null}
          <span className="mt-2.5 flex h-5 items-center gap-1.5 text-xs text-foreground/80">
            <ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === thread.providerId) ?? { id: thread.providerId }} fallback="Bot" className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{model ? modelName(model) : ""}</span>
            <span className="ml-auto shrink-0 tabular-nums transition-opacity group-focus-within/card:opacity-0 group-hover/card:opacity-0">{ago(touched(thread), shared.now)}</span>
          </span>
        </button>
      </ThreadContextMenu>
      <span className="absolute bottom-2 right-2 opacity-0 focus-within:opacity-100 group-hover/card:opacity-100 has-[[data-state=open]]:opacity-100">
        <Menu thread={thread} rename={rename} />
      </span>
    </li>
  );
}

const heard = new Map<string, { moment: number; text: string }>();
/** Markdown as one plain line, for a glimpse of an answer. */
export const plain = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s*\|.*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*`]|__/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** The beginning of the chat's last answer. */
function Said({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const { id, latestAttentionAt } = thread;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (heard.get(id)?.moment === latestAttentionAt) return;
    let here = true;
    Promise.resolve()
      .then(() => sdk.threads.output({ threadId: id }))
      .then((r) => {
        heard.set(id, { moment: latestAttentionAt, text: plain(r.output ?? "").slice(0, 240) });
        if (here) redraw((n) => n + 1);
      })
      .catch(() => undefined);
    return () => void (here = false);
  }, [sdk, id, latestAttentionAt]);
  const text = heard.get(id)?.text;
  return text ? <span className="mt-1.5 line-clamp-2 text-xs leading-[1.45] text-foreground/80">{text}</span> : null;
}

function List({ list, items, shared }: { list: Dressed[]; items: Item[]; shared: Shared }) {
  return (
    <div className="space-y-3">
      {list.map((ws) => {
        const own = items.filter((i) => i.ws.project.id === ws.project.id);
        return (
          <section key={ws.project.id} aria-label={ws.name} style={tinted(ws.color)} className="ws-lane rounded-2xl p-2">
            <h3 className="flex h-9 items-center gap-2 px-1.5 text-sm font-semibold text-foreground">
              <Tile ws={ws} size="size-6 rounded-md text-xs" />
              {nameBeside(ws)}
              <span className="text-xs font-normal text-foreground/80">{plural(own.length, "чат", "чата", "чатов")}</span>
            </h3>
            <ul className="ws-card overflow-hidden rounded-xl">
              {own.map((item) => <Line key={item.thread.id} item={item} shared={shared} />)}
              <li className="p-1"><StartChat ws={ws} /></li>
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Line({ item, shared }: { item: Item; shared: Shared }) {
  const { thread, target, agents, ready } = item;
  const [renaming, setRenaming] = useState(false);
  const { providers } = useProviders();
  const model = useModel(thread);
  const on = shared.openId === target.id;
  if (renaming) return <li className="p-1"><Rename thread={thread} done={() => setRenaming(false)} /></li>;
  return (
    <li className="flex items-center border-b border-foreground/8 pr-1.5">
      <button type="button" data-card={thread.id} aria-pressed={on} title={thread.displayTitle} onClick={() => shared.open(target.id)} className={cx("flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 text-left text-[13px] text-foreground hover:bg-foreground/5", focus, on && "bg-foreground/8")}>
        <span className="grid w-4 shrink-0 place-items-center">{item.state === "done" ? <Icon name="Check" className="size-3.5 text-foreground/70" /> : <StateMark state={item.state} />}</span>
        <span className="sr-only">{item.words}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{thread.displayTitle}</span>
        <span className="w-24 shrink-0 text-xs text-foreground/80">{agents.length > 0 ? tr("Агенты: {0} из {1}", ready, agents.length) : ""}</span>
        <span className="flex w-32 shrink-0 items-center gap-1.5 text-xs text-foreground/80">
          <ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === thread.providerId) ?? { id: thread.providerId }} fallback="Bot" className="size-3.5 shrink-0" />
          <span className="truncate">{model ? modelName(model) : ""}</span>
        </span>
        <span className="w-14 shrink-0 text-right text-xs tabular-nums text-foreground/80">{ago(touched(thread), shared.now)}</span>
      </button>
      <Menu thread={thread} rename={() => setRenaming(true)} />
    </li>
  );
}

/** The chat itself, beside the board. */
function ChatPane({ thread, ws, close }: { thread: Thread; ws: Dressed; close: () => void }) {
  const navigate = useBbNavigate();
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !(e.target as HTMLElement | null)?.closest?.("[data-promptbox], [role=dialog], [role=menu], input")) close();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [close]);
  return (
    <aside aria-label={tr("Чат: {0}", thread.displayTitle)} className="ws-pane ws-pop flex w-[min(520px,48%)] shrink-0 flex-col overflow-hidden rounded-2xl @max-[820px]:absolute @max-[820px]:inset-x-4 @max-[820px]:bottom-4 @max-[820px]:top-0 @max-[820px]:z-10 @max-[820px]:w-auto">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-foreground/10 pl-3 pr-2">
        <Tile ws={ws} size="size-6 rounded-md text-xs" />
        <h3 title={thread.displayTitle} className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{thread.displayTitle}</h3>
        <button type="button" onClick={() => navigate.toThread(thread.id)} className={cx("h-8 shrink-0 cursor-pointer rounded-lg px-2.5 text-xs text-foreground hover:bg-foreground/5", focus)}>{tr("На весь экран")}</button>
        <button type="button" aria-label={tr("Закрыть чат")} title={tr("Закрыть чат")} onClick={close} className={cx(iconButton, "size-8")}>
          <Icon name="X" className="size-4" />
        </button>
      </header>
      <ThreadChat threadId={thread.id} variant="compact" className="min-h-0 flex-1" />
    </aside>
  );
}
