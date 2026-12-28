/** The left column above the projects: search and the few places to go. bb's
 * own strip of icons is not needed beside it, and everything that stood there
 * is under "Ещё". */
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import {
  experimental_Icon as Icon,
  experimental_SidebarNavigationIcon as NavIcon,
  experimental_useSidebarNavigation as useNavigation,
  experimental_useSidebarNavigationSplit as useNavigationSplit,
  type ExperimentalSidebarNavigationItem as Item,
} from "@get-bb/plugin-sdk/app";
import { SideSwitch, useSide } from "./files";
import { useLang } from "./follow";
import { tr } from "./lang";
import { ResultsIcon } from "./results";
import { useStored } from "./store";
import { cx, focus, iconButton } from "./ui";

/** A value both the column's top and the project list see. */
function shared<T>(first: T) {
  let value = first;
  const heard = new Set<() => void>();
  const hear = (tell: () => void) => {
    heard.add(tell);
    return () => void heard.delete(tell);
  };
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const tell of [...heard]) tell();
    },
    use: () => useSyncExternalStore(hear, () => value),
  };
}
export const query = shared("");
/** How many tops are on screen: without one (the user chose bb's own
 * navigation) the project list draws the search itself. */
export const tops = shared(0);
/** Whether the project list is on screen, to show what was found. */
export const lists = shared(0);
/** Whether a chat is open: files are always somebody's. */
export const chatOpen = shared(false);

export function SearchField({ ready }: { ready?: () => void }) {
  const text = query.use();
  return (
    <div className="ws-find relative">
      <Icon name="Search" aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-foreground/75" />
      <input
        value={text}
        onChange={(e) => {
          query.set(e.target.value);
          if (e.target.value) ready?.();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !text) return;
          e.stopPropagation();
          query.set("");
        }}
        placeholder={tr("Найти чат")}
        aria-label={tr("Найти чат")}
        title={tr("Ищет по названиям чатов и по словам внутри переписки")}
        className={cx("ws-field h-9 w-full rounded-[10px] pl-[34px] pr-8 text-[13px] text-foreground placeholder:text-foreground/75", focus)}
      />
      {text ? (
        <button type="button" aria-label={tr("Очистить поиск")} title={tr("Очистить поиск")} onClick={() => query.set("")} className={cx(iconButton, "absolute right-1.5 top-1.5 size-6")}>
          <Icon name="X" className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export const line = "flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm text-foreground";

/** bb's own places in the plugin's words; a plugin's page keeps its own name. */
const WORDS: Record<string, string> = {
  "__bb__/new-thread": "Новый чат",
  "__bb__/extensions": "Плагины",
  "workspace-ui/skills": "Скиллы",
  "workspace-ui/agents": "Агенты",
  "workspace-ui/results": "Результаты",
  "workspace-ui/connectors": "Коннекторы",
  "__bb__/automations": "Автоматизации",
};
const NEW = "__bb__/new-thread";
const AGENTS = "workspace-ui/agents";
const RESULTS = "workspace-ui/results";
/** Three places in sight under the new chat, the rest is under "Ещё", first
 * what a user sets up now and then. */
const FIRST = [NEW, AGENTS, RESULTS, "workspace-ui/skills"];
const NEXT = ["workspace-ui/connectors", "__bb__/extensions", "__bb__/automations"];
/** The field above searches the chats, and the page of skills has the
 * catalogue: bb's own doors to the same are not repeated. */
const TWICE = ["__bb__/search-threads", "__bb__/skills"];
/** bb draws plugins and connectors with one and the same plug. */
const SIGNS: Record<string, ReactNode> = { [NEW]: <Icon name="Plus" className="size-4" />, [RESULTS]: <ResultsIcon />, "__bb__/extensions": <Icon name="Puzzle" className="size-4" /> };

function Place({ item, active, held, go, icon }: { item: Item; active: boolean; held: boolean; go: (id: string, split: boolean) => void; icon?: ReactNode }) {
  const { splitProps } = useNavigationSplit(item.id);
  const words = WORDS[item.id];
  return (
    <button
      type="button"
      {...splitProps}
      // The plugin sends a new chat to the project the user is in: see newproject.ts.
      {...(item.id === NEW ? { "data-ws-new-chat": "", "aria-keyshortcuts": item.shortcut?.ariaKeyShortcuts } : {})}
      aria-current={active ? "page" : undefined}
      disabled={item.isDisabled || item.isLoading}
      onClick={(e) => go(item.id, e.metaKey || e.ctrlKey)}
      className={cx(line, focus, "disabled:cursor-default disabled:opacity-60", active ? "ws-active font-medium" : "hover:bg-foreground/5")}
    >
      <span className="grid size-[22px] shrink-0 place-items-center">{icon ?? <NavIcon icon={item.icon} className="size-4" />}</span>
      <span className="min-w-0 flex-1 truncate">{words ? tr(words) : item.label}</span>
      {held && item.shortcut ? <span aria-hidden className="text-xs text-foreground/75">{item.shortcut.label}</span> : null}
      {item.badge ? <span className="text-xs text-foreground/75">{item.badge.label}</span> : null}
    </button>
  );
}

export function ColumnTop() {
  const lang = useLang();
  const { items, activeItemId, isHomeActive, isShortcutModifierHeld, actions } = useNavigation();
  const [more, setMore] = useStored("more", false);
  useLayoutEffect(() => {
    tops.set(tops.get() + 1);
    return () => tops.set(tops.get() - 1);
  }, []);
  const go = (id: string, split: boolean) => actions.activate(id, { target: split ? "split" : "current" });
  const place = (item: Item) => <Place key={item.id} item={item} active={item.id === activeItemId} held={isShortcutModifierHeld} go={go} icon={SIGNS[item.id]} />;
  const those = (ids: readonly string[]) => ids.map((id) => items.find((i) => i.id === id)).filter((i) => i !== undefined);
  const first = those(FIRST);
  const next = those(NEXT);
  const rest = [...next, ...items.filter((i) => !first.includes(i) && !next.includes(i) && !TWICE.includes(i.id))];
  // The page that is open keeps its line in sight.
  const here = rest.find((i) => i.id === activeItemId);
  // Among the files the column is an editor's: only the way back stays.
  const listed = lists.use() > 0;
  const [side] = useSide();
  const inChat = chatOpen.use();
  if (listed && inChat && side === "files")
    return (
      <div className="ws-side ws-top @container px-2 pt-1" translate={lang === "en" ? "no" : undefined}>
        <SideSwitch inChat />
      </div>
    );
  return (
    <div className="ws-side ws-top @container px-2 pt-1" translate={lang === "en" ? "no" : undefined}>
      {listed ? <div className="pb-2"><SideSwitch inChat={inChat} /></div> : null}
      <SearchField ready={() => !isHomeActive && lists.get() === 0 && actions.goHome()} />
      <nav aria-label={tr("Разделы")} className="ws-glass mt-2 rounded-xl p-1">
        {first.map(place)}
        {rest.length > 0 ? (
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cx(line, focus, "hover:bg-foreground/5")}>
            <span className="grid size-[22px] shrink-0 place-items-center"><Icon name="MoreHorizontal" className="size-4" /></span>
            <span className="min-w-0 flex-1 truncate">{tr("Ещё")}</span>
            <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", more && "rotate-180")} />
          </button>
        ) : null}
        {more ? <div className="max-h-[38vh] overflow-y-auto pl-3">{rest.map(place)}</div> : here ? <div className="pl-3">{place(here)}</div> : null}
      </nav>
    </div>
  );
}
