/** What chats and agents have made, as pictures one can look at: the page of
 * all chats, the panel beside one chat and the line under one agent. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { experimental_Icon as Icon, Markdown, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { button } from "./agent";
import { RoleIcon } from "./crew";
import { useCrew, type Crew } from "./crewdata";
import { ending, KINDS, type Kind } from "./finds";
import { useCalmPage } from "./corner";
import { useLang } from "./follow";
import { locale, tr } from "./lang";
import { ago, buildTree, descendants, isWorking, touched, type Thread } from "./model";
import { roleName } from "./roles";
import type { rpcContract } from "./server";
import type { Found } from "./made";
import { ProjectFilter } from "./projectfilter";
import { useStored } from "./store";
import { cx, dress, focus, useLooks } from "./ui";

export const RESULTS_TAB = { id: "results", context: { kind: "thread" }, availability: "fixed" } as const;

/** Paths of a 24 by 24 drawing, as for the roles. */
const DRAWN: Record<Kind, string> = {
  image: "M5.5 4.5h13A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1.5-1.5ZM4.3 16.6l4.4-4.4 3.6 3.6 2.4-2.4 5 5M15.3 8.8h.01",
  video: "M5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5ZM10.3 9.1v5.8l4.6-2.9Z",
  audio: "M5 10v4M8.5 7v10M12 4.5v15M15.5 8v8M19 10.5v3",
  page: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM4.3 12h15.4M12 4c2.3 2.3 3.4 5 3.4 8s-1.1 5.7-3.4 8c-2.3-2.3-3.4-5-3.4-8S9.7 6.3 12 4Z",
  doc: "M7 3.5h6.5L18 8v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5ZM13.3 3.7V8.2h4.5M8.7 12.5h6.6M8.7 16h4.3",
  archive: "M4.5 5h15v4h-15ZM6 9v9.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V9M10 12.7h4",
};
const drawing = (d: string, className: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx("shrink-0", className)}>
    <path d={d} />
  </svg>
);
export const KindIcon = ({ kind, className = "size-4" }: { kind: Kind; className?: string }) => drawing(DRAWN[kind], className);
/** Four pictures in a square: the sign of the page itself. */
export const ResultsIcon = ({ className = "size-4" }: { className?: string }) => drawing("M5 4h4.5v7H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM13.5 4H19a1 1 0 0 1 1 1v3h-6.5ZM13.5 12H20v7a1 1 0 0 1-1 1h-5.5ZM4 15h5.5v5H5a1 1 0 0 1-1-1Z", className);

/** What a tile says about a file it cannot show, and what the player is called. */
const ONE: Record<Kind, string> = { image: "Картинка", video: "Видео", audio: "Звук", page: "Страница", doc: "Документ", archive: "Архив" };
const MANY: Record<Kind, string> = { image: "Картинки", video: "Видео", audio: "Звук", page: "Страницы", doc: "Документы", archive: "Архивы" };

const link = (file: Found, more = "") => `/api/v1/plugins/workspace-ui/http/result?id=${file.id}&v=${file.at}${more}`;
/** The words of the agent, or a file name made readable. */
export const titleOf = (file: Found) => file.label || file.name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ").trim() || file.name;
const weight = (bytes: number) => {
  const [n, unit] = bytes >= 1_048_576 ? [bytes / 1_048_576, tr("МБ")] : [Math.max(1, bytes / 1024), tr("КБ")];
  return `${n.toLocaleString(locale(), { maximumFractionDigits: n < 10 ? 1 : 0 })} ${unit}`;
};

/** Files called the same are told apart by their folder. */
export function named(files: Found[]): Found[] {
  const times = new Map<string, number>();
  for (const f of files) times.set(titleOf(f), (times.get(titleOf(f)) ?? 0) + 1);
  return files.map((f) => (f.label || times.get(titleOf(f)) === 1 ? f : { ...f, label: `${titleOf(f)} (${f.path.split("/").at(-2) ?? ""})` }));
}

/* What is found is kept for the whole window: three places ask for the same. */
interface Part {
  key: string;
  version: string;
  busy: boolean;
}
const kept = new Map<string, { at: number; version: string; files: Found[] }>();
/** The questions are numbered: an answer that comes after a newer one is old. */
let asked = 0;
const told = new Map<string, number>();
const heard = new Set<() => void>();
let rung = 0;
const ring = () => {
  rung++;
  for (const one of [...heard]) one();
};
const hear = (one: () => void) => {
  heard.add(one);
  return () => void heard.delete(one);
};
/** For tests: another window starts knowing nothing. */
export const forgetResults = () => (kept.clear(), told.clear());

const REST = 10_000;
const AGAIN = 20_000;
/** So many chats are asked about at once. */
const PART = 100;

/** Chats in portions by age: a new chat or a new message touches one portion,
 * and what the others have made is not looked for again. A main chat and its
 * agents go together, for it names what they have made. */
export function partsOf(threads: readonly Thread[]): Part[] {
  const byId = new Map(threads.map((t) => [t.id, t]));
  const mainOf = (t: Thread) => {
    const seen = new Set([t.id]);
    for (let up = byId.get(t.parentThreadId ?? ""); up && !seen.has(up.id); up = byId.get(t.parentThreadId ?? "")) (seen.add(up.id), (t = up));
    return t.id;
  };
  const families = new Map<string, Thread[]>();
  for (const t of [...threads].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))) {
    const main = mainOf(t);
    families.set(main, [...(families.get(main) ?? []), t]);
  }
  const portions: Thread[][] = [[]];
  for (const family of families.values()) {
    if (portions.at(-1)!.length + family.length > PART) portions.push([]);
    // One work of more chats than may be asked about at once is asked in pieces.
    for (let i = 0; i < family.length; i += PART) {
      if (i > 0) portions.push([]);
      portions.at(-1)!.push(...family.slice(i, i + PART));
    }
  }
  const parts: Part[] = [];
  for (const own of portions) {
    if (own.length === 0) continue;
    parts.unshift({ key: own.map((t) => t.id).join(), version: own.map((t) => `${t.latestAttentionAt}${t.status}`).join(), busy: own.some(isWorking) });
  }
  return parts;
}

/** One list out of the portions: a file two of them name stays one file. */
export function joined(portions: readonly (readonly Found[])[]): Found[] {
  if (portions.length === 1) return named([...portions[0]!]);
  const all = new Map<string, Found>();
  // The oldest chats first: who named a file first has made it.
  for (const file of [...portions].reverse().flat()) {
    const known = all.get(file.id);
    all.set(file.id, known ? { ...file, label: file.label || known.label, threads: [...new Set([...known.threads, ...file.threads])] } : file);
  }
  return named([...all.values()].sort((a, b) => b.at - a.at));
}

/** The files of these chats, newest first. Undefined until first looked for. */
export function useResults(threads: readonly Thread[]): Found[] | undefined {
  const rpc = useRpc<typeof rpcContract>();
  useSyncExternalStore(hear, () => rung);
  const parts = useMemo(() => partsOf(threads), [threads]);
  const now = useRef(parts);
  now.current = parts;
  const sign = parts.map((p) => `${p.key}\n${p.version}\n${p.busy}`).join("\n\n");
  useEffect(() => {
    if (!sign) return;
    let here = true;
    let going = false;
    const ask = async (again: boolean) => {
      if (going || document.visibilityState !== "visible") return;
      going = true;
      // The newest portion first, one after another.
      for (const part of now.current) {
        const last = kept.get(part.key);
        if (!here || (last && last.version === part.version && !(again && part.busy))) continue;
        const number = ++asked;
        try {
          const files = await rpc.call("results", { threadIds: part.key.split(",") });
          if (number < (told.get(part.key) ?? 0)) continue;
          told.set(part.key, number);
          kept.set(part.key, { at: Date.now(), version: part.version, files });
          ring();
        } catch {
          // Asked again with the next message.
        }
      }
      going = false;
    };
    const first = now.current.some((p) => !kept.has(p.key));
    const rest = Math.max(0, ...now.current.map((p) => kept.get(p.key)).map((last) => (last ? last.at + REST - Date.now() : 0)));
    const soon = setTimeout(() => void ask(false), first ? 0 : rest);
    const timer = now.current.some((p) => p.busy) ? setInterval(() => void ask(true), AGAIN) : undefined;
    // A window out of sight asks nothing, and makes up for it when it is back.
    const back = () => void ask(false);
    document.addEventListener("visibilitychange", back);
    return () => {
      here = false;
      document.removeEventListener("visibilitychange", back);
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [rpc, sign]);
  const portions = parts.map((p) => kept.get(p.key)?.files).filter((files) => files !== undefined);
  const list = useRef<{ portions: Found[][]; all: Found[] }>(undefined);
  if (!list.current || list.current.portions.length !== portions.length || portions.some((f, i) => list.current!.portions[i] !== f)) list.current = { portions, all: portions.length ? joined(portions) : [] };
  if (threads.length === 0) return NONE;
  return portions.length ? list.current.all : undefined;
}
const NONE: Found[] = [];

/** Files the user marked, kept on the server for every window. */
function useStars() {
  const rpc = useRpc<typeof rpcContract>();
  const [ids, setIds] = useState<readonly string[]>([]);
  const load = useCallback(() => {
    rpc.call("stars_get", null).then(setIds, () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("stars", load);
  const flip = useCallback(
    (id: string) => {
      const on = !ids.includes(id);
      setIds(on ? [...ids, id] : ids.filter((one) => one !== id));
      rpc.call("stars_set", { id, on }).then(setIds, load);
    },
    [rpc, ids, load],
  );
  return { ids: useMemo(() => new Set(ids), [ids]), flip };
}
type Stars = ReturnType<typeof useStars>;

const StarIcon = ({ on, className }: { on: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden className={cx("shrink-0", className)}>
    <path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z" />
  </svg>
);

/** The small picture of a file, or its sign where there is none. */
function Small({ file, className, moving = false }: { file: Found; className?: string; moving?: boolean }) {
  const [none, setNone] = useState(false);
  const plain = none || file.kind === "audio" || file.kind === "archive";
  return (
    <span className={cx("relative grid place-items-center overflow-hidden bg-foreground/[0.06] text-foreground/75", className)}>
      {plain ? (
        <span className="flex flex-col items-center gap-1.5">
          <KindIcon kind={file.kind} className="size-7" />
          <span className="text-xs font-medium uppercase">{ending(file.name)}</span>
        </span>
      ) : (
        <img src={link(file, "&small=1")} alt="" loading="lazy" decoding="async" onError={() => setNone(true)} className={cx("absolute inset-0 size-full", file.kind === "doc" || file.kind === "page" ? "object-cover object-top" : "object-cover")} />
      )}
      {file.kind === "video" && moving ? <video src={link(file)} muted autoPlay loop playsInline aria-hidden className="absolute inset-0 size-full object-cover" /> : null}
      {file.kind === "video" && !plain && !moving ? (
        <span aria-hidden className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-white">
          <svg viewBox="0 0 24 24" fill="currentColor" className="size-3"><path d="M7 4.5v15l12.5-7.5Z" /></svg>
        </span>
      ) : null}
    </span>
  );
}

/** Who made it, in one short line. */
function Maker({ thread, crew, chat, more }: { thread: Thread | undefined; crew: Crew; chat?: ReactNode; more: string }) {
  const role = thread?.parentThreadId ? crew.who(thread) : null;
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs leading-4 text-foreground/75">
      {role ? <RoleIcon role={role} className="size-3.5" /> : null}
      <span className="min-w-0 truncate">{role ? roleName(role) : chat ?? tr("Главный чат")}</span>
      <span className="shrink-0">· {more}</span>
    </span>
  );
}

const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const dayKey = (at: number) => new Date(at).toDateString();
export function dayName(at: number, now: number) {
  if (dayKey(at) === dayKey(now)) return tr("Сегодня");
  if (dayKey(at) === dayKey(now - 86_400_000)) return tr("Вчера");
  return new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "long", ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

interface Around {
  threads: ReadonlyMap<string, Thread>;
  crew: Crew;
  /** Said under a file of a main chat, where several chats are shown together. */
  chat?: (thread: Thread) => string;
}

const STEP = 36;
const chip = "flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] text-foreground hover:bg-foreground/[0.08] aria-pressed:bg-foreground aria-pressed:font-medium aria-pressed:text-background";

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** One file in the grid. A film plays without sound while the pointer is on it. */
function Card({ file, around, open, stars, className, when = clock }: { file: Found; when?: (at: number) => string; around: Around; open: (id: string) => void; stars: Stars; className?: string }) {
  const [moving, setMoving] = useState(false);
  const maker = around.threads.get(file.threads[0]!);
  const on = stars.ids.has(file.id);
  return (
    <li className={cx("group/file relative min-w-0", className)} onPointerEnter={(e) => { if (file.kind === "video" && e.pointerType === "mouse" && !still()) setMoving(true); }} onPointerLeave={() => setMoving(false)}>
      <button type="button" onClick={() => open(file.id)} title={[file.name, maker?.displayTitle].filter(Boolean).join("\n")} className={cx("block w-full cursor-pointer rounded-xl text-left", focus)}>
        <Small file={file} moving={moving} className="aspect-[4/3] w-full rounded-xl ring-1 ring-foreground/10 transition-shadow duration-150 group-hover/file:ring-2 group-hover/file:ring-foreground/30 motion-reduce:transition-none" />
        <span className="mt-1.5 line-clamp-2 break-words text-[13px] font-medium leading-[17px] text-foreground">{titleOf(file)}</span>
        <Maker thread={maker} crew={around.crew} chat={maker && around.chat?.(maker)} more={when(file.at)} />
      </button>
      <button
        type="button"
        aria-pressed={on}
        aria-label={tr("В избранное")}
        title={on ? tr("Убрать из избранного") : tr("В избранное")}
        onClick={() => stars.flip(file.id)}
        className={cx("absolute right-1.5 top-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:opacity-100 group-hover/file:opacity-100", on ? "opacity-100" : "opacity-0", focus)}
      >
        <StarIcon on={on} className="size-4" />
      </button>
    </li>
  );
}

/** Away from the headings of days the time alone says too little. */
const lately = (at: number) => (dayKey(at) === dayKey(Date.now()) ? clock(at) : ago(at, Date.now()));

type Tab = Kind | "stars" | null;

/** All files by day, the newest first, or only one kind of them. `shown` are
 * the ones the main chat itself told the user about; the rest are what agents
 * used on the way. */
export function ResultsBoard({ files, shown, around, head, filter }: { files: readonly Found[]; shown: (file: Found) => boolean; around: Around; head?: ReactNode; filter?: ReactNode }) {
  const [short, setShort] = useStored("results-short", false);
  const [tab, setTab] = useState<Tab>(null);
  const [words, setWords] = useState("");
  const [most, setMost] = useState(STEP);
  const [open, setOpen] = useState<string | null>(null);
  const stars = useStars();
  const main = useMemo(() => files.filter(shown), [files, shown]);
  const both = main.length > 0 && main.length < files.length;
  const base = both && short ? main : files;
  const marked = useMemo(() => files.filter((f) => stars.ids.has(f.id)), [files, stars.ids]);
  const tabs: [Tab, string, number, ReactNode][] = [
    [null, tr("Все файлы"), base.length, <ResultsIcon />],
    ...KINDS.map((k): [Tab, string, number, ReactNode] => [k, tr(MANY[k]), base.filter((f) => f.kind === k).length, <KindIcon kind={k} />]).filter(([, , n]) => n > 0),
    ...(marked.length ? [["stars", tr("Избранное"), marked.length, <StarIcon on={false} className="size-4" />] as [Tab, string, number, ReactNode]] : []),
  ];
  const picked = tabs.some(([k]) => k === tab) ? tab : null;
  const ask = words.trim().toLowerCase();
  const fits = useMemo(() => {
    const said = (f: Found) => `${f.label} ${f.name} ${f.threads.map((id) => around.threads.get(id)?.displayTitle ?? "").join(" ")}`.toLowerCase();
    return (picked === "stars" ? marked : base).filter((f) => (!picked || picked === "stars" || f.kind === picked) && (!ask || said(f).includes(ask)));
  }, [base, marked, picked, ask, around.threads]);
  const now = Date.now();
  const days = useMemo(() => {
    const out: [string, Found[]][] = [];
    for (const file of fits.slice(0, most)) {
      const last = out.at(-1);
      if (last && last[0] === dayKey(file.at)) last[1].push(file);
      else out.push([dayKey(file.at), [file]]);
    }
    return out;
  }, [fits, most]);
  const search = files.length > 24 || words !== "";
  return (
    <div className="space-y-5">
      {head || filter || search ? (
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          {head}
          <div className="flex w-full flex-wrap items-center gap-2 empty:hidden @min-[640px]:w-auto">
            {filter}
            {search ? (
              <label className="flex h-9 min-w-40 flex-1 items-center gap-2 rounded-full bg-foreground/[0.06] px-3.5 focus-within:ring-2 focus-within:ring-ring @min-[640px]:w-56">
                <Icon name="Search" className="size-3.5 shrink-0 text-foreground/75" />
                <input type="search" value={words} onChange={(e) => { setWords(e.target.value); setMost(STEP); }} placeholder={tr("Найти файл")} aria-label={tr("Найти файл")} className="w-full min-w-0 bg-transparent text-[13px] text-foreground outline-none placeholder:text-foreground/75" />
              </label>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 empty:hidden">
        {tabs.length > 2 ? (
          <div role="group" aria-label={tr("Вид файлов")} className="flex min-w-0 flex-wrap gap-1">
            {tabs.map(([k, name, n, icon]) => (
              <button key={k ?? "all"} type="button" aria-pressed={picked === k} onClick={() => { setTab(k); setMost(STEP); }} className={cx(chip, focus)}>
                {icon}
                {name} <span className="tabular-nums opacity-75">{n}</span>
              </button>
            ))}
          </div>
        ) : null}
        {both ? (
          <label title={tr("Останется то, что показал сам главный чат")} className="flex h-8 cursor-pointer items-center gap-2 rounded-full px-1 text-[13px] text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <input type="checkbox" checked={short} onChange={(e) => { setShort(e.target.checked); setMost(STEP); }} className="size-4 cursor-pointer accent-foreground outline-none" />
            {tr("Скрыть рабочие файлы агентов")}
          </label>
        ) : null}
      </div>
      {days.map(([day, own]) => (
        <section key={day} aria-label={dayName(own[0]!.at, now)}>
          <h3 className="mb-2 text-[13px] font-semibold text-foreground">{dayName(own[0]!.at, now)}</h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-3 gap-y-4">
            {own.map((file) => <Card key={file.id} file={file} around={around} open={setOpen} stars={stars} />)}
          </ul>
        </section>
      ))}
      {fits.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-foreground/80">{tr("Ничего не нашлось.")}</p>
          {ask || picked ? <button type="button" onClick={() => { setWords(""); setTab(null); }} className={cx(button, focus)}>{tr("Показать все файлы")}</button> : null}
        </div>
      ) : null}
      {fits.length > most ? (
        <button type="button" onClick={() => setMost(most + STEP * 2)} className={cx(button, focus)}>{tr("Показать ещё: {0}", fits.length - most)}</button>
      ) : null}
      {open ? <Viewer files={fits} at={open} go={setOpen} around={around} stars={stars} /> : null}
    </div>
  );
}

const TALL = "max-h-[calc(100dvh-172px)] max-w-full";
const sheet = "h-full w-full overflow-y-auto rounded-lg bg-background text-foreground";

const GIVEN = "background foreground muted muted-foreground subtle-foreground card card-foreground popover popover-foreground surface-raised surface-recessed primary primary-foreground secondary secondary-foreground accent accent-foreground border input ring brand destructive destructive-foreground destructive-text warning warning-text success attention diff-added diff-removed chart-1 chart-2 chart-3 chart-4 chart-5 chart-6 radius font-sans font-mono".split(" ");
/** A page made to stand in a chat counts on bb's colours, so here it gets them too. */
export function inTheme(page: string): string {
  if (!/var\(--(foreground|background|card|muted|border)/.test(page) || /--(foreground|background)\s*:/.test(page)) return page;
  const now = getComputedStyle(document.documentElement);
  const style = `<style>:root{${GIVEN.map((name) => `--${name}:${now.getPropertyValue(`--${name}`).replace(/[<{}]/g, "")};`).join("")}}body{margin:0;padding:24px;background:var(--background);color:var(--foreground);font:14px/1.5 var(--font-sans),system-ui}</style>`;
  // A style before the doctype would switch the page to the rules of old browsers.
  const start = /^\s*(<!doctype[^>]*>)?/i.exec(page)![0];
  return start + style + page.slice(start.length);
}

/** A text or a page is read as it is: the first part of a very long one. */
function Read({ file, lose }: { file: Found; lose: () => void }) {
  const [text, setText] = useState<string>();
  useEffect(() => {
    let here = true;
    fetch(link(file), { headers: { range: `bytes=0-${file.kind === "page" ? 5_000_000 : 300_000}` } })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => here && setText(t), () => here && lose());
    return () => {
      here = false;
    };
  }, [file, lose]);
  if (text === undefined) return <p className="text-[13px] text-white/85">{tr("Загружаю")}</p>;
  // Its own scripts run with no way to bb, as pages shown inside a chat do.
  if (file.kind === "page") return <iframe title={titleOf(file)} sandbox="allow-scripts" srcDoc={inTheme(text)} className="h-full w-full max-w-[1200px] rounded-lg bg-white" />;
  if (ending(file.name) === "csv") return <pre className={cx(sheet, "max-w-[1100px] p-6 text-[13px]")}>{text}</pre>;
  return <div className={cx(sheet, "ws-read max-w-[840px] px-6 py-6 @min-[640px]:px-10 @min-[640px]:py-8")}><Markdown content={text} /></div>;
}

function Whole({ file }: { file: Found }) {
  const [broken, setBroken] = useState(false);
  const lose = useCallback(() => setBroken(true), []);
  if (!broken && file.kind === "image") return <img src={link(file)} alt={titleOf(file)} onError={() => setBroken(true)} className={cx(TALL, "rounded-lg object-contain")} />;
  if (!broken && file.kind === "video") return <video src={link(file)} controls autoPlay playsInline onError={() => setBroken(true)} className={cx(TALL, "rounded-lg")} />;
  if (!broken && file.kind === "audio") return <audio src={link(file)} controls autoPlay onError={() => setBroken(true)} className="w-[min(520px,100%)]" />;
  if (!broken && (file.kind === "page" || ["md", "csv"].includes(ending(file.name)))) return <Read file={file} lose={lose} />;
  const drawn = file.kind !== "audio" && file.kind !== "archive";
  return (
    <span className="flex flex-col items-center gap-3">
      {drawn ? <img src={link(file, "&small=wide")} alt="" className="max-h-[calc(100dvh-210px)] max-w-full rounded-lg bg-white object-contain" /> : <span className="flex flex-col items-center gap-2 py-6"><KindIcon kind={file.kind} className="size-14" /></span>}
      <span className="text-[13px] text-white/85">{tr("{0}, {1}. Чтобы открыть файл целиком, скачайте его.", tr(ONE[file.kind]), weight(file.size))}</span>
    </span>
  );
}

const dark = "cursor-pointer bg-white/[0.12] text-white hover:bg-white/20 outline-none focus-visible:ring-2 focus-visible:ring-white";
const onDark = cx(dark, "flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium");
const round = cx(dark, "grid shrink-0 place-items-center rounded-full");

/** One file as large as the window lets it, with the neighbours a key away. */
export function Viewer({ files, at, go, around, stars }: { files: readonly Found[]; at: string; go: (id: string | null) => void; around: Around; stars?: Stars }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const lang = useLang();
  const box = useRef<HTMLDialogElement>(null);
  const [lost, setLost] = useState<string | null>(null);
  const i = files.findIndex((f) => f.id === at);
  const file = files[i];
  const step = useCallback((by: number) => { const next = files[i + by]; if (next) go(next.id); }, [files, i, go]);
  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    dialog?.querySelector<HTMLElement>("[data-ws-close]")?.focus();
  }, []);
  // The file went away while it was looked at.
  useEffect(() => { if (!file) go(null); }, [file, go]);
  if (!file) return null;
  const maker = around.threads.get(file.threads[0]!);
  // The chat that told the user about it says the most.
  const teller = file.threads.map((id) => around.threads.get(id)).find((t) => t && !t.parentThreadId) ?? maker;
  const beside = file.kind === "doc" || file.kind === "page";
  const inPanel = () => {
    if (!teller) return;
    const environmentId = teller.environment?.id;
    const target = teller.host ? { kind: "host" as const, hostId: teller.host.id, path: file.path } : environmentId ? { kind: "workspace" as const, environmentId, path: file.path } : null;
    if (target && navigate.experimental_openFilePreview({ target, location: null })) go(null);
    else setLost(tr("Здесь боковой панели нет. Откройте чат и посмотрите файл там."));
  };
  return (
    <dialog
      ref={box}
      aria-label={titleOf(file)}
      translate={lang === "en" ? "no" : undefined}
      onClose={() => go(null)}
      onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.wsAside !== undefined) go(null); }}
      onKeyDown={(e) => {
        // A player moves its own time with the same keys.
        if (e.target instanceof HTMLMediaElement || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      }}
      className="ws-viewer m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-white outline-none backdrop:bg-black/90"
    >
      <div className="grid h-full grid-rows-[auto_1fr_auto]">
        <header className="flex items-start gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-[15px] font-semibold leading-5">{titleOf(file)}</h2>
            <p className="mt-0.5 truncate text-[13px] text-white/80">
              {[maker?.parentThreadId ? roleName(around.crew.who(maker) ?? "worker") : (maker && around.chat?.(maker)) || tr("Главный чат"), `${dayName(file.at, Date.now())}, ${clock(file.at)}`, file.name, weight(file.size)].join(" · ")}
            </p>
          </div>
          {files.length > 1 ? <span className="shrink-0 pt-2 text-[13px] text-white/80">{tr("{0} из {1}", i + 1, files.length)}</span> : null}
          {stars ? <button type="button" aria-pressed={stars.ids.has(file.id)} aria-label={tr("В избранное")} title={stars.ids.has(file.id) ? tr("Убрать из избранного") : tr("В избранное")} onClick={() => stars.flip(file.id)} className={cx(round, "size-9")}><StarIcon on={stars.ids.has(file.id)} className="size-[18px]" /></button> : null}
          <button type="button" data-ws-close="" aria-label={tr("Закрыть")} title={tr("Закрыть")} onClick={() => go(null)} className={cx(round, "size-9")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden className="size-4"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </header>
        <div data-ws-aside="" className="grid min-h-0 grid-cols-[44px_1fr_44px] items-center gap-2 px-3">
          {i > 0 ? <button type="button" aria-label={tr("Предыдущий файл")} onClick={() => step(-1)} className={cx(round, "size-11")}><Icon name="ChevronLeft" className="size-5" /></button> : <span />}
          <div key={file.id} data-ws-aside="" className="grid h-full min-h-0 min-w-0 place-items-center">
            <Whole file={file} />
          </div>
          {i < files.length - 1 ? <button type="button" aria-label={tr("Следующий файл")} onClick={() => step(1)} className={cx(round, "size-11")}><Icon name="ChevronRight" className="size-5" /></button> : <span />}
        </div>
        <footer className="flex flex-wrap items-center justify-center gap-2 px-5 pb-5 pt-4">
          {beside && teller ? <button type="button" onClick={inPanel} className={onDark}>{tr("Открыть рядом с чатом")}</button> : null}
          <a href={link(file, "&save=1")} download={file.name} className={onDark}><Icon name="Download" className="size-4" />{tr("Скачать")}</a>
          <button
            type="button"
            onClick={() => rpc.call("file_reveal", { path: file.path, threadId: file.threads[0] ?? null, attachedTo: null }).then((r) => setLost(r.ok ? null : tr("Не удалось показать файл")), () => setLost(tr("Не удалось показать файл")))}
            className={onDark}
          >
            <Icon name="Folder" className="size-4" />{tr("Показать в папке")}
          </button>
          {teller ? <button type="button" onClick={() => { go(null); navigate.toThread(teller.id); }} className={onDark}><Icon name="MessageSquare" className="size-4" />{tr("Открыть чат")}</button> : null}
          {maker ? (
            <button
              type="button"
              title={tr("Откроется новый чат, где этот файл уже назван")}
              onClick={() => { go(null); navigate.toCompose({ projectId: maker.projectId, initialPrompt: `${tr("Возьми за основу этот файл: {0}", file.path)}\n`, focusPrompt: true }); }}
              className={onDark}
            >
              <Icon name="Plus" className="size-4" />{tr("Новый чат с этим файлом")}
            </button>
          ) : null}
          {lost ? <p role="status" className="w-full text-center text-[13px] text-white/85">{lost}</p> : null}
        </footer>
      </div>
    </dialog>
  );
}

/** Chats, and those put away in the archive too: their files are still there. */
function useAllThreads() {
  const state = useSidebarThreads(BOTH);
  const old = state.experimental_archived;
  useEffect(() => {
    if (old?.status === "ready" && old.hasNextPage && !old.isFetchingNextPage && !old.isFetchNextPageError) void old.fetchNextPage();
  }, [old]);
  return state;
}
const BOTH = { experimental_lifecycles: ["active", "archived"] } as const;

/** A chat with everybody who works for it. */
function useFamily(id: string | null, threads: readonly Thread[]) {
  return useMemo(() => {
    const main = threads.find((t) => t.id === id);
    if (!main) return [];
    return [main, ...descendants(buildTree(threads.filter((t) => t.projectId === main.projectId && !t.isHidden)), main.id)];
  }, [threads, id]);
}
/** How many files this chat and its agents have made. */
export const useResultsOf = (id: string | null) => useResults(useFamily(id, useSidebarThreads().threads));
export const useHasResults = ({ threadId }: { threadId: string }) => (useResultsOf(threadId)?.length ?? 0) > 0;

function useAround(family: readonly Thread[], chat?: (thread: Thread) => string): Around {
  const threads = useMemo(() => new Map(family.map((t) => [t.id, t])), [family]);
  const crew = useCrew(useMemo(() => family.filter((t) => t.parentThreadId), [family]));
  return { threads, crew, chat };
}

/** The tab beside a chat. */
export function ResultsTab({ threadId }: { threadId: string }) {
  const lang = useLang();
  const family = useFamily(threadId, useAllThreads().threads);
  const files = useResults(family);
  const around = useAround(family);
  const shown = useCallback((f: Found) => f.threads.includes(threadId), [threadId]);
  return (
    <div className="@container h-full overflow-y-auto px-4 py-4" translate={lang === "en" ? "no" : undefined}>
      {files?.length ? <ResultsBoard files={files} shown={shown} around={around} /> : <p className="text-sm text-foreground/80">{files ? tr("Здесь появятся картинки, видео и файлы, которые сделает чат.") : tr("Загружаю")}</p>}
    </div>
  );
}

/** The last files of one agent, under its answer. */
export function MadeBy({ thread }: { thread: Thread }) {
  const own = useMemo(() => [thread], [thread]);
  const files = useResults(own);
  const around = useAround(own);
  const [open, setOpen] = useState<string | null>(null);
  if (!files?.length) return null;
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium text-foreground/75">{tr("Что сделал")}</h4>
      <ul className="flex flex-wrap gap-2">
        {files.slice(0, 6).map((file) => (
          <li key={file.id}>
            <button type="button" title={titleOf(file)} aria-label={titleOf(file)} onClick={() => setOpen(file.id)} className={cx("block cursor-pointer rounded-lg", focus)}>
              <Small file={file} className="h-[60px] w-20 rounded-lg ring-1 ring-foreground/10 hover:ring-2 hover:ring-foreground/30" />
            </button>
          </li>
        ))}
        {files.length > 6 ? (
          <li><button type="button" onClick={() => setOpen(files[6]!.id)} className={cx("grid h-[60px] w-20 cursor-pointer place-items-center rounded-lg bg-foreground/[0.07] text-[13px] font-medium text-foreground hover:bg-foreground/[0.12]", focus)}>{tr("Ещё {0}", files.length - 6)}</button></li>
        ) : null}
      </ul>
      {open ? <Viewer files={files} at={open} go={setOpen} around={around} /> : null}
    </div>
  );
}

/** What the main chats told about last, on the start page. */
export function FreshResults() {
  const navigate = useBbNavigate();
  const { threads } = useAllThreads();
  const alive = useMemo(() => threads.filter((t) => !t.isHidden), [threads]);
  const files = useResults(alive);
  const around = useAround(alive, (t) => t.displayTitle);
  const stars = useStars();
  const [open, setOpen] = useState<string | null>(null);
  const last = useMemo(() => (files ?? []).filter((f) => f.threads.some((id) => !around.threads.get(id)?.parentThreadId)).slice(0, 7), [files, around.threads]);
  if (last.length === 0) return null;
  return (
    <section aria-label={tr("Свежие результаты")} className="ws-glass mt-4 rounded-2xl p-2">
      <div className="flex h-10 items-center justify-between gap-2 pl-2.5 pr-1">
        <h3 className="text-sm font-semibold text-foreground">{tr("Свежие результаты")}</h3>
        <button type="button" onClick={() => navigate.toPluginPanel("results")} className={cx("flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs text-foreground hover:bg-foreground/5", focus)}>
          {tr("Все результаты")}
          <Icon name="ChevronRight" fallback="ArrowRight" className="size-3.5" />
        </button>
      </div>
      <ul className="grid grid-cols-3 gap-3 px-2.5 pb-2 pt-1 @min-[560px]:grid-cols-5 @min-[860px]:grid-cols-7">
        {last.map((file, i) => <Card key={file.id} file={file} around={around} open={setOpen} stars={stars} when={lately} className={i > 4 ? "hidden @min-[860px]:block" : i > 2 ? "hidden @min-[560px]:block" : ""} />)}
      </ul>
      {open ? <Viewer files={last} at={open} go={setOpen} around={around} stars={stars} /> : null}
    </section>
  );
}

/** Everything all chats have made. */
export function ResultsPage() {
  const lang = useLang();
  useCalmPage();
  const { threads, projects, status } = useAllThreads();
  const { looks } = useLooks();
  const [project, setProject] = useState<string | null>(null);
  const alive = useMemo(() => threads.filter((t) => !t.isHidden), [threads]);
  const files = useResults(alive);
  const around = useAround(alive, (t) => t.displayTitle);
  const homeOf = useCallback((f: Found) => around.threads.get(f.threads[0]!)?.projectId, [around.threads]);
  const dressed = useMemo(() => dress(projects, looks), [projects, looks, lang]);
  const own = dressed.filter((ws) => files?.some((f) => homeOf(f) === ws.project.id));
  const picked = own.some((ws) => ws.project.id === project) ? project : null;
  const some = useMemo(() => (files ?? []).filter((f) => !picked || homeOf(f) === picked), [files, picked, homeOf]);
  const shown = useCallback((f: Found) => f.threads.some((id) => !around.threads.get(id)?.parentThreadId), [around.threads]);
  const head = (
    <div className="min-w-60 max-w-xl flex-1">
      <h2 className="text-xl font-semibold text-foreground">{tr("Результаты")}</h2>
      <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">{tr("Всё, что сделали чаты и агенты: картинки, видео, документы. Нажмите на файл, чтобы посмотреть крупно.")}</p>
    </div>
  );
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="@container mx-auto w-full max-w-[1080px] space-y-5">
        {files?.length ? (
          <ResultsBoard files={some} shown={shown} around={around} head={head} filter={own.length > 1 ? <ProjectFilter projects={own} count={(id) => files.filter((f) => !id || homeOf(f) === id).length} picked={picked} pick={setProject} /> : null} />
        ) : head}
        {files?.length ? null : (
          <p className="ws-glass rounded-xl p-5 text-sm text-foreground/80">{files && status === "ready" ? tr("Пока пусто. Попросите чат сделать картинку, видео или документ, и результат появится здесь.") : tr("Загружаю")}</p>
        )}
      </div>
    </div>
  );
}
