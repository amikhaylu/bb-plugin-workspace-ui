/** What chats and agents have made, as pictures one can look at: the page of
 * all chats, the panel beside one chat and the line under one agent. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { experimental_Icon as Icon, Markdown, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { button } from "./agent";
import { RoleIcon } from "./crew";
import { useCrew, type Crew } from "./crewdata";
import { ending, KINDS, type Kind } from "./finds";
import { useLang } from "./follow";
import { locale, tr } from "./lang";
import { buildTree, descendants, isWorking, touched, type Thread } from "./model";
import { roleName } from "./roles";
import type { rpcContract } from "./server";
import type { Found } from "./made";
import { cx, dress, focus, nameBeside, Tile, useLooks, type Dressed } from "./ui";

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
const kept = new Map<string, { at: number; version: string; files: Found[] }>();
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
export const forgetResults = () => kept.clear();

const REST = 10_000;
const AGAIN = 20_000;
const MOST = 200;

/** The files of these chats, newest first. Undefined until first looked for. */
export function useResults(threads: readonly Thread[]): Found[] | undefined {
  const rpc = useRpc<typeof rpcContract>();
  useSyncExternalStore(hear, () => rung);
  const asked = useMemo(() => [...threads].sort((a, b) => touched(b) - touched(a)).slice(0, MOST), [threads]);
  const key = asked.map((t) => t.id).sort().join();
  const version = asked.map((t) => `${t.id}${t.latestAttentionAt}${t.status}`).sort().join();
  const busy = asked.some(isWorking);
  useEffect(() => {
    if (!key) return;
    let going = false;
    const ask = () => {
      if (going || document.visibilityState !== "visible") return;
      going = true;
      rpc.call("results", { threadIds: key.split(",") }).then(
        (files) => {
          kept.set(key, { at: Date.now(), version, files: named(files) });
          ring();
        },
        () => undefined,
      ).finally(() => {
        going = false;
      });
    };
    const last = kept.get(key);
    const rest = last ? last.at + REST - Date.now() : 0;
    const soon = !last || last.version !== version ? setTimeout(ask, Math.max(0, rest)) : undefined;
    const timer = busy ? setInterval(ask, AGAIN) : undefined;
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [rpc, key, version, busy]);
  return key ? kept.get(key)?.files : [];
}

/** The small picture of a file, or its sign where there is none. */
function Small({ file, className }: { file: Found; className?: string }) {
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
      {file.kind === "video" && !plain ? (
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

/** All files: by kind, by day, the newest first. `shown` are the ones the main
 * chat itself told the user about; the rest are what agents used on the way. */
export function ResultsBoard({ files, shown, around, head, filter }: { files: readonly Found[]; shown: (file: Found) => boolean; around: Around; head?: ReactNode; filter?: ReactNode }) {
  const [all, setAll] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [words, setWords] = useState("");
  const [most, setMost] = useState(STEP);
  const [open, setOpen] = useState<string | null>(null);
  const main = useMemo(() => files.filter(shown), [files, shown]);
  const both = main.length > 0 && main.length < files.length;
  const base = both && !all ? main : files;
  const kinds = KINDS.map((k) => [k, base.filter((f) => f.kind === k).length] as const).filter(([, n]) => n > 0);
  const picked = kinds.some(([k]) => k === kind) ? kind : null;
  const ask = words.trim().toLowerCase();
  const fits = useMemo(() => {
    const said = (f: Found) => `${f.label} ${f.name} ${f.threads.map((id) => around.threads.get(id)?.displayTitle ?? "").join(" ")}`.toLowerCase();
    return base.filter((f) => (!picked || f.kind === picked) && (!ask || said(f).includes(ask)));
  }, [base, picked, ask, around.threads]);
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
  return (
    <div className="space-y-5">
      {head || files.length > 24 ? (
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
          {head}
          {files.length > 24 ? (
            <label className="flex h-9 w-full items-center gap-2 rounded-full bg-foreground/[0.06] px-3.5 focus-within:ring-2 focus-within:ring-ring @min-[640px]:w-60">
              <Icon name="Search" className="size-3.5 shrink-0 text-foreground/75" />
              <input type="search" value={words} onChange={(e) => { setWords(e.target.value); setMost(STEP); }} placeholder={tr("Найти файл")} aria-label={tr("Найти файл")} className="w-full min-w-0 bg-transparent text-[13px] text-foreground outline-none placeholder:text-foreground/75" />
            </label>
          ) : null}
        </div>
      ) : null}
      {filter}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
        {both ? (
          <div role="group" aria-label={tr("Что показывать")} className="flex rounded-full bg-foreground/[0.06] p-0.5">
            {([[false, tr("Главное"), main.length], [true, tr("Всё"), files.length]] as const).map(([on, name, n]) => (
              <button
                key={name}
                type="button"
                aria-pressed={all === on}
                title={on ? tr("И рабочие файлы агентов") : tr("То, что показал главный чат")}
                onClick={() => { setAll(on); setMost(STEP); }}
                className={cx("h-7 cursor-pointer rounded-full px-3 text-[13px] text-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:shadow-sm", focus)}
              >
                {name} <span className="text-foreground/75">{n}</span>
              </button>
            ))}
          </div>
        ) : null}
        {kinds.length > 1 ? (
          <div role="group" aria-label={tr("Вид файлов")} className="-mx-1 flex min-w-0 flex-wrap gap-1">
            {kinds.map(([k, n]) => (
              <button key={k} type="button" aria-pressed={picked === k} onClick={() => { setKind(picked === k ? null : k); setMost(STEP); }} className={cx(chip, focus)}>
                <KindIcon kind={k} className="size-4" />
                {tr(MANY[k])} <span className="opacity-75">{n}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {days.map(([day, own]) => (
        <section key={day} aria-label={dayName(own[0]!.at, now)}>
          <h3 className="mb-2 text-[13px] font-semibold text-foreground">{dayName(own[0]!.at, now)}</h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-3 gap-y-4">
            {own.map((file) => {
              const maker = around.threads.get(file.threads[0]!);
              return (
                <li key={file.id} className="min-w-0">
                  <button type="button" onClick={() => setOpen(file.id)} title={[file.name, maker?.displayTitle].filter(Boolean).join("\n")} className={cx("group/file block w-full cursor-pointer rounded-xl text-left", focus)}>
                    <Small file={file} className="aspect-[4/3] w-full rounded-xl ring-1 ring-foreground/10 transition-shadow duration-150 group-hover/file:ring-2 group-hover/file:ring-foreground/30 motion-reduce:transition-none" />
                    <span className="mt-1.5 line-clamp-2 break-words text-[13px] font-medium leading-[17px] text-foreground">{titleOf(file)}</span>
                    <Maker thread={maker} crew={around.crew} chat={maker && around.chat?.(maker)} more={clock(file.at)} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {fits.length === 0 ? <p className="text-sm text-foreground/80">{tr("Ничего не нашлось.")}</p> : null}
      {fits.length > most ? (
        <button type="button" onClick={() => setMost(most + STEP * 2)} className={cx(button, focus)}>{tr("Показать ещё: {0}", fits.length - most)}</button>
      ) : null}
      {open ? <Viewer files={fits} at={open} go={setOpen} around={around} /> : null}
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
export function Viewer({ files, at, go, around }: { files: readonly Found[]; at: string; go: (id: string | null) => void; around: Around }) {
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
          <button type="button" autoFocus aria-label={tr("Закрыть")} title={tr("Закрыть")} onClick={() => go(null)} className={cx(round, "size-9")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden className="size-4"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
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
          {lost ? <p role="status" className="w-full text-center text-[13px] text-white/85">{lost}</p> : null}
        </footer>
      </div>
    </dialog>
  );
}

/** A chat with everybody who works for it. */
function useFamily(id: string | null) {
  const { threads } = useSidebarThreads();
  return useMemo(() => {
    const main = threads.find((t) => t.id === id);
    if (!main) return [];
    return [main, ...descendants(buildTree(threads.filter((t) => t.projectId === main.projectId && !t.isHidden)), main.id)];
  }, [threads, id]);
}
/** How many files this chat and its agents have made. */
export const useResultsOf = (id: string | null) => useResults(useFamily(id));
export const useHasResults = ({ threadId }: { threadId: string }) => (useResultsOf(threadId)?.length ?? 0) > 0;

function useAround(family: readonly Thread[], chat?: (thread: Thread) => string): Around {
  const threads = useMemo(() => new Map(family.map((t) => [t.id, t])), [family]);
  const crew = useCrew(useMemo(() => family.filter((t) => t.parentThreadId), [family]));
  return { threads, crew, chat };
}

/** The tab beside a chat. */
export function ResultsTab({ threadId }: { threadId: string }) {
  const lang = useLang();
  const family = useFamily(threadId);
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

function ProjectFilter({ projects, picked, pick }: { projects: Dressed[]; picked: string | null; pick: (id: string | null) => void }) {
  return (
    <div role="group" aria-label={tr("Проекты")} className="-mx-1 flex flex-wrap gap-1">
      {projects.map((ws) => (
        <button key={ws.project.id} type="button" aria-pressed={picked === ws.project.id} onClick={() => pick(picked === ws.project.id ? null : ws.project.id)} className={cx(chip, "pl-1.5", focus)}>
          <Tile ws={ws} size="size-5 rounded-md text-[11px]" />
          <span className="max-w-40 truncate">{nameBeside(ws)}</span>
        </button>
      ))}
    </div>
  );
}

/** Everything all chats have made. */
export function ResultsPage() {
  const lang = useLang();
  const { threads, projects, status } = useSidebarThreads();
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
    <div className="min-w-60 flex-1">
      <h2 className="text-xl font-semibold text-foreground">{tr("Результаты")}</h2>
      <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">{tr("Картинки, видео и файлы, которые сделали чаты и агенты. Нажмите, чтобы посмотреть крупно.")}</p>
    </div>
  );
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="@container mx-auto w-full max-w-[1080px] space-y-5">
        {files?.length ? (
          <ResultsBoard files={some} shown={shown} around={around} head={head} filter={own.length > 1 ? <ProjectFilter projects={own} picked={picked} pick={setProject} /> : null} />
        ) : head}
        {files?.length ? null : (
          <p className="ws-glass rounded-xl p-5 text-sm text-foreground/80">{files && status === "ready" ? tr("Пока пусто. Попросите чат сделать картинку, видео или документ, и результат появится здесь.") : tr("Загружаю")}</p>
        )}
      </div>
    </div>
  );
}
