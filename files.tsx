/** The left column as an editor's: instead of the chats, the files of the open
 * chat's folder. A click opens a file in bb's own editor on the right, and the
 * chat stays between them. */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { useLang } from "./follow";
import { tr } from "./lang";
import { stateOf, type Thread } from "./model";
import type { rpcContract } from "./server";
import { useStored } from "./store";
import { findFiles, folderOf, nameOf, touchedDirs, treeOf, type Changed, type Dir, type Mark } from "./tree";
import { cx, focus, Menu } from "./ui";

export type Side = "chats" | "files";
export const useSide = () => useStored<Side>("side", "chats");

const MOST = 20_000;
const FOUND = 200;
/** A long folder is drawn in parts. */
const PART = 200;
const AGAIN = 10_000;

/** bb opens a file only for something that stands in the chat's own pane. The
 * chat's header does, and lends its hand to the left column. */
const doors = new Map<string, (environmentId: string, path: string) => boolean>();
export function useDoor(threadId: string) {
  const navigate = useBbNavigate();
  useEffect(() => {
    const open = (environmentId: string, path: string) => navigate.experimental_openFilePreview({ target: { kind: "workspace", environmentId, path }, location: null });
    doors.set(threadId, open);
    return () => {
      if (doors.get(threadId) === open) doors.delete(threadId);
    };
  }, [threadId, navigate]);
}

const segment = "h-8 min-w-0 flex-1 cursor-pointer truncate rounded-lg px-3 text-[13px]";

/** Chats or files: what the left column shows. */
export function SideSwitch({ inChat }: { inChat: boolean }) {
  const [chosen, setSide] = useSide();
  const side = inChat ? chosen : "chats";
  return (
    <div role="group" aria-label={tr("Что показать слева")} className="ws-glass flex gap-1 rounded-xl p-1">
      {([["chats", tr("Чаты")], ["files", tr("Файлы")]] as const).map(([id, words]) => (
        <button key={id} type="button" aria-pressed={side === id} disabled={id === "files" && !inChat} title={id === "files" && !inChat ? tr("Откройте чат, и здесь появятся все файлы его папки.") : undefined} onClick={() => setSide(id)} className={cx(segment, side === id ? "ws-active font-semibold text-foreground" : "font-medium text-foreground/80 enabled:hover:text-foreground disabled:cursor-default", focus)}>
          {words}
        </button>
      ))}
    </div>
  );
}

const changedSchema = z.object({
  outcome: z.string(),
  files: z.array(z.object({ path: z.string(), changeKind: z.string(), additions: z.number(), deletions: z.number(), origin: z.string() })).optional(),
});
const markOf = (kind: string, origin: string): Mark => (kind === "deleted" ? "gone" : kind === "added" || origin === "untracked" ? "new" : "changed");

interface Folder {
  paths: string[];
  /** There are more files than are shown. */
  cut: boolean;
  /** null: the folder keeps no history of changes. */
  changed: Changed[] | null;
}

/** The files of one folder and what has changed in it, read again when the
 * chat has done something. */
function useFolder(environmentId: string | null, base: string | null, stamp: string, busy: boolean) {
  const sdk = useSdk();
  const [all, setAll] = useState<{ id: string; folder: Folder | null } | null>(null);
  const wanted = useRef(environmentId);
  wanted.current = environmentId;
  const load = useCallback(() => {
    if (!environmentId) return;
    const changes = (target: object) => sdk.plugins.callRpc({ pluginId: "bb--git", method: "files", input: { environmentId, target, ignoreWhitespace: false } as never, outputSchema: changedSchema });
    Promise.all([
      Promise.resolve().then(() => sdk.environments.paths({ environmentId, includeFiles: true, includeDirectories: false, limit: MOST })),
      // A copy is compared with the branch it was made from: there everything is its own work.
      Promise.resolve()
        .then(() => (base ? changes({ type: "all", mergeBaseBranch: base }).catch(() => changes({ type: "uncommitted" })) : changes({ type: "uncommitted" })))
        .catch(() => null),
    ]).then(
      ([{ paths, truncated }, git]) =>
        // The folder of a chat left meanwhile must not take the place of this one's.
        wanted.current === environmentId && setAll({
          id: environmentId,
          folder: {
            paths: paths.map((p) => p.path),
            cut: truncated,
            changed: git?.files?.map((f) => ({ path: f.path, mark: markOf(f.changeKind, f.origin), added: f.additions, removed: f.deletions })) ?? null,
          },
        }),
      () => wanted.current === environmentId && setAll((had) => (had?.id === environmentId && had.folder ? had : { id: environmentId, folder: null })),
    );
  }, [sdk, environmentId, base]);
  useEffect(load, [load, stamp]);
  useEffect(() => {
    window.addEventListener("focus", load);
    const timer = busy ? setInterval(() => document.visibilityState === "visible" && load(), AGAIN) : undefined;
    return () => {
      window.removeEventListener("focus", load);
      clearInterval(timer);
    };
  }, [load, busy]);
  return all?.id === environmentId ? all.folder : undefined;
}

const INK: Record<Mark, string> = {
  new: "text-emerald-800 dark:text-emerald-300",
  changed: "text-amber-800 dark:text-amber-300",
  gone: "text-red-800 line-through dark:text-red-300",
};
const DOTS: Record<Mark, string> = { new: "bg-emerald-600 dark:bg-emerald-400", changed: "bg-amber-600 dark:bg-amber-400", gone: "bg-red-600 dark:bg-red-400" };
const SAID: Record<Mark, string> = { new: "Новый файл", changed: "Изменён", gone: "Удалён" };
const row = cx("ws-file flex h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left text-[13px] text-foreground hover:bg-foreground/5 aria-[current]:bg-foreground/10", focus);
const inset = (depth: number) => ({ paddingLeft: 6 + depth * 14 });

interface Drawn {
  open: ReadonlySet<string>;
  turn: (path: string) => void;
  marks: ReadonlyMap<string, Mark>;
  touched: ReadonlySet<string>;
  now: string | null;
  show: (path: string) => void;
  more: (path: string) => ReactNode;
}

const File = memo(function File({ path, name, depth, drawn, note }: { path: string; name: string; depth: number; drawn: Drawn; note?: ReactNode }) {
  const mark = drawn.marks.get(path);
  return (
    <li className="group/file relative">
      <button type="button" data-row disabled={mark === "gone"} aria-current={drawn.now === path || undefined} title={mark ? `${path}\n${tr(SAID[mark])}` : path} onClick={() => drawn.show(path)} className={cx(row, "disabled:cursor-default")} style={inset(depth)}>
        <span className="size-3.5 shrink-0" />
        <Icon name="File" className="size-3.5 shrink-0 text-foreground/60" />
        <span className={cx("min-w-0 truncate", mark && INK[mark])}>{name}</span>
        {note}
        {mark && !note ? <span className={cx("ml-auto size-1.5 shrink-0 rounded-full", DOTS[mark])}><span className="sr-only">{tr(SAID[mark])}</span></span> : null}
      </button>
      {mark === "gone" ? null : <span className="ws-solid absolute right-1 top-0.5 rounded-md bg-background opacity-0 focus-within:opacity-100 group-hover/file:opacity-100">{drawn.more(path)}</span>}
    </li>
  );
});

function Branch({ dir, depth, drawn }: { dir: Dir; depth: number; drawn: Drawn }) {
  const [parts, setParts] = useState(1);
  const shown = dir.files.slice(0, parts * PART);
  return (
    <>
      {dir.dirs.map((d) => {
        const open = drawn.open.has(d.path);
        return (
          <li key={d.path}>
            <button type="button" data-row aria-expanded={open} title={d.path} onClick={() => drawn.turn(d.path)} className={row} style={inset(depth)}>
              <Icon name="ChevronRight" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-100 motion-reduce:transition-none", open && "rotate-90")} />
              <Icon name={open ? "FolderOpen" : "Folder"} fallback="Folder" className="size-3.5 shrink-0 text-foreground/75" />
              <span className="min-w-0 truncate">{d.name}</span>
              {drawn.touched.has(d.path) && !open ? <span className="ml-auto size-1.5 shrink-0 rounded-full bg-amber-600 dark:bg-amber-400"><span className="sr-only">{tr("Внутри есть изменения")}</span></span> : null}
            </button>
            {open ? <ul><Branch dir={d} depth={depth + 1} drawn={drawn} /></ul> : null}
          </li>
        );
      })}
      {shown.map((f) => <File key={f.path} path={f.path} name={f.name} depth={depth} drawn={drawn} />)}
      {dir.files.length > shown.length ? (
        <li>
          <button type="button" data-row onClick={() => setParts(parts + 1)} className={cx(row, "font-medium")} style={inset(depth + 1)}>{tr("Ещё {0}", dir.files.length - shown.length)}</button>
        </li>
      ) : null}
    </>
  );
}

/** Which folders stand open in each place, as long as the window lives. */
const opened = new Map<string, ReadonlySet<string>>();

/** Up and down go through the rows, right and left open and close a folder. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-row]:not(:disabled)"));
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const isOpen = rows[at]!.getAttribute("aria-expanded");
  if (e.key === "ArrowDown" || e.key === "ArrowUp") rows[at + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
  else if ((e.key === "ArrowRight" && isOpen === "false") || (e.key === "ArrowLeft" && isOpen === "true")) rows[at]!.click();
  else return;
  e.preventDefault();
}

const pill = "h-7 cursor-pointer rounded-lg px-2.5 text-xs text-foreground/80 hover:bg-foreground/5 aria-pressed:bg-foreground/10 aria-pressed:font-semibold aria-pressed:text-foreground";

export function FilesSide({ thread, place, base, count }: { thread: Thread | undefined; place: { name: string; tile: ReactNode } | undefined; base: string | null; count: number }) {
  useLang();
  const rpc = useRpc<typeof rpcContract>();
  const [, setSide] = useSide();
  const environment = thread?.environment ?? null;
  const id = environment?.id ?? null;
  const state = thread && stateOf(thread);
  const folder = useFolder(id, environment?.isWorktree ? base : null, `${state}:${count}`, state === "working");
  const [words, setWords] = useState("");
  const [only, setOnly] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => {
    setWords("");
    setNow(null);
    setLost(null);
  }, [id]);
  const tree = useMemo(() => (folder ? treeOf(folder.paths) : null), [folder]);
  const changed = folder?.changed ?? null;
  const marks = useMemo(() => new Map((changed ?? []).map((c) => [c.path, c.mark])), [changed]);
  const touched = useMemo(() => touchedDirs(changed ?? []), [changed]);
  const open = (id && opened.get(id)) || NONE;
  const drawn: Drawn = {
    open,
    turn: (path) => {
      const next = new Set(open);
      if (!next.delete(path)) next.add(path);
      if (id) opened.set(id, next);
      redraw((n) => n + 1);
    },
    marks,
    touched,
    now,
    show: (path) => {
      if (!id) return;
      const done = doors.get(thread!.id)?.(id, path) ?? false;
      setLost(done ? null : tr("Файл не открылся. Откройте чат и попробуйте ещё раз."));
      if (done) setNow(path);
    },
    more: (path) => (
      <Menu
        label={tr("Что можно сделать с файлом")}
        size="size-6"
        deeds={[
          { icon: "Folder", words: tr("Показать в папке"), run: () => void rpc.call("file_reveal", { path, threadId: thread!.id, attachedTo: null }).then((r) => setLost(r.ok ? null : tr("Не удалось показать файл")), () => setLost(tr("Не удалось показать файл"))) },
          { icon: "Copy", words: tr("Скопировать путь"), run: () => void navigator.clipboard.writeText(path).catch(() => undefined) },
        ]}
      />
    ),
  };
  const hint = (text: string) => (
    <div className="ws-glass rounded-xl p-4 text-[13px] leading-5 text-foreground">
      <p className="text-pretty">{text}</p>
      <button type="button" onClick={() => setSide("chats")} className={cx("mt-3 h-8 cursor-pointer rounded-lg bg-foreground/[0.07] px-3 font-medium hover:bg-foreground/[0.12]", focus)}>{tr("К чатам")}</button>
    </div>
  );
  if (!thread || !id) return hint(thread ? tr("У этого чата нет своей папки с файлами.") : tr("Откройте чат, и здесь появятся все файлы его папки."));
  if (folder === null) return hint(tr("Не удалось прочитать папку этого чата. Возможно, её рабочую копию уже убрали."));
  const found = words.trim() ? findFiles(folder?.paths ?? [], words, FOUND) : null;
  const flat = (paths: readonly string[], note?: (path: string) => ReactNode) => paths.map((path) => <File key={path} path={path} name={nameOf(path)} depth={-1} drawn={drawn} note={note?.(path) ?? <span className="ml-auto min-w-0 shrink-[4] truncate pl-2 text-xs text-foreground/75">{folderOf(path)}</span>} />);
  return (
    <section aria-label={tr("Файлы чата")} className="ws-glass rounded-xl p-1 pb-2">
      <div className="flex items-center gap-2.5 px-2 pb-1.5 pt-1.5">
        {place?.tile}
        <span className="min-w-0 flex-1">
          <h2 translate="no" className="truncate text-sm font-semibold leading-5 text-foreground">{place?.name ?? thread.displayTitle}</h2>
          <p title={environment?.branchName ?? undefined} className="truncate text-xs leading-4 text-foreground/80">
            {environment?.isWorktree ? tr("Отдельная копия") : tr("Папка проекта")}
            {environment?.branchName && !OWN_BRANCH.test(environment.branchName) ? `, ${environment.branchName}` : ""}
          </p>
        </span>
      </div>
      <div className="relative px-1 pb-1.5">
        <Icon name="Search" aria-hidden className="pointer-events-none absolute left-3.5 top-[17px] size-4 -translate-y-1/2 text-foreground/75" />
        <input value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === "Escape" && words && (e.stopPropagation(), setWords(""))} aria-label={tr("Найти файл")} placeholder={tr("Найти файл")} className={cx("ws-field h-[34px] w-full rounded-[10px] pl-[34px] pr-3 text-[13px] text-foreground placeholder:text-foreground/75", focus)} />
      </div>
      {changed && changed.length > 0 && !found ? (
        <div role="group" aria-label={tr("Какие файлы показать")} className="flex gap-1 px-1 pb-1.5">
          <button type="button" aria-pressed={!only} onClick={() => setOnly(false)} className={cx(pill, focus)}>{tr("Все")}</button>
          <button type="button" aria-pressed={only} onClick={() => setOnly(true)} className={cx(pill, focus)}>{tr("Изменённые")} <span className="font-normal text-foreground/75">{changed.length}</span></button>
        </div>
      ) : null}
      {lost ? <p role="alert" className="px-2 pb-1.5 text-xs text-red-800 dark:text-red-300">{lost}</p> : null}
      <ul onKeyDown={walk}>
        {folder === undefined || !tree ? (
          <li className="px-2 py-1 text-xs text-foreground/75">{tr("Читаю папку")}</li>
        ) : found ? (
          found.length > 0 ? flat(found) : <li className="px-2 py-1 text-xs text-foreground/75">{tr("Такого файла нет")}</li>
        ) : only && changed && changed.length > 0 ? (
          flat(changed.map((c) => c.path), (path) => {
            const c = changed.find((one) => one.path === path)!;
            return (
              <>
                <span className="min-w-0 shrink-[4] truncate text-xs text-foreground/75">{folderOf(path)}</span>
                <span className="ml-auto flex shrink-0 gap-1.5 pl-1 text-xs tabular-nums">
                  {c.added > 0 ? <span className="text-emerald-800 dark:text-emerald-300">+{c.added}</span> : null}
                  {c.removed > 0 ? <span className="text-red-800 dark:text-red-300">−{c.removed}</span> : null}
                </span>
              </>
            );
          })
        ) : folder.paths.length > 0 ? (
          <Branch dir={tree} depth={0} drawn={drawn} />
        ) : (
          <li className="px-2 py-1 text-xs text-foreground/75">{tr("Папка пока пустая")}</li>
        )}
        {folder?.cut && !found ? <li className="px-2 pt-1.5 text-xs text-foreground/75">{tr("Файлов очень много, здесь только первые {0}", MOST)}</li> : null}
      </ul>
    </section>
  );
}
const NONE: ReadonlySet<string> = new Set();
/** The name bb gives a copy's branch by itself: it tells a person nothing. */
const OWN_BRANCH = /^bb\/thr_/;
