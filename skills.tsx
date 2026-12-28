/** Skills and ready-made agents, laid out by where they work: everywhere, in a
 * group of projects or in one of them. Each can be given to further places. */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_useProviders as useProviders, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { button } from "./agent";
import { COLORS } from "./colors";
import { Card, field, link, strong } from "./connectors";
import { useLang } from "./follow";
import { getLang, plural, tr } from "./lang";
import { parseLink } from "./link";
import type { rpcContract } from "./server";
import { cx, dress, focus, Menu, nameBeside, Tile, useBoard, useLooks, type Deed } from "./ui";
import { ALL, groupPlace, pageOf, projectPlace, search, toggled, type Item, type Kind } from "./where";

/** So many of each list are in sight, to see all the places at once; more of
 * what was looked for. */
const FEW = 3;
const SOME = 8;
const PAUSE = 350;
type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

/** A place as the page shows it. */
interface Spot {
  place: string;
  name: string;
  about: string;
  icon: ReactNode;
  /** Its name on the command line. */
  said: string;
  /** The project a chat from here starts in. */
  projectId: string | undefined;
  /** The group it stands under. */
  group?: string | undefined;
}

function useSpots(): Spot[] {
  const { projects } = useSidebarThreads();
  const { looks } = useLooks();
  const { board } = useBoard(projects);
  const lang = useLang();
  return useMemo(() => {
    const own = new Map(dress(projects, looks).map((ws) => [ws.project.id, ws]));
    const { groups, loose } = board;
    const project = (id: string, group?: string): Spot[] => {
      const ws = own.get(id);
      return ws ? [{ place: projectPlace(id), name: nameBeside(ws), about: tr("Только в этом проекте"), icon: <Tile ws={ws} size="size-full rounded-[inherit] text-[length:inherit]" />, said: "project", projectId: id, group }] : [];
    };
    return [
      { place: ALL, name: tr("Во всех проектах"), about: tr("Работает в любом чате"), icon: <Icon name="Layers" className="size-[55%]" />, said: "all", projectId: undefined },
      ...groups.flatMap((g) => {
        const { color, emoji } = g.look ?? {};
        const mark = { name: g.name, color: color === undefined ? "#52525b" : COLORS[color % COLORS.length]!, look: g.look ?? {} };
        const inside = g.projects.flatMap((id) => own.get(id) ?? []);
        const icon = emoji || color !== undefined ? <Tile ws={mark} size="size-full rounded-[inherit] text-[length:inherit]" /> : <Icon name="Folder" className="size-[55%]" />;
        return [{ place: groupPlace(g.id), name: nameBeside(mark), about: inside.length > 0 ? tr("В каждом проекте группы: {0}", inside.map(nameBeside).join(", ")) : tr("В группе пока нет проектов"), icon, said: `"group:${g.name}"`, projectId: g.projects[0] }, ...g.projects.flatMap((id) => project(id, groupPlace(g.id)))];
      }),
      ...loose.flatMap((id) => project(id)),
    ];
  }, [projects, looks, board, lang]);
}
const Sign = ({ spot, size }: { spot: Spot; size: string }) => <span aria-hidden className={cx("grid shrink-0 place-items-center text-foreground", !spot.place.startsWith("project:") && "bg-foreground/[0.07]", size)}>{spot.icon}</span>;

function Readers({ ids }: { ids: readonly string[] }) {
  const { providers } = useProviders();
  const known = ids.flatMap((id) => providers.find((p) => p.id === id) ?? []);
  if (known.length === 0) return null;
  const words = tr("Уже читают: {0}", known.map((p) => p.displayName).join(", "));
  return (
    <span title={words} className="flex shrink-0 items-center gap-1 text-foreground/80">
      {known.slice(0, 3).map((p) => <ProviderIcon key={p.id} providerKind="agent" provider={p} fallback="Bot" className="size-4" />)}
      {known.length > 3 ? <span className="text-xs">+{known.length - 3}</span> : null}
      <span className="sr-only">{words}</span>
    </span>
  );
}

/** Where one works now, and the list of places to change it. With `fresh` it is
 * the button that adds one: a place is chosen, and the list closes. */
function Where({ item, spots, set, hold = () => undefined, fresh }: { item: Item; spots: readonly Spot[]; set: (places: string[]) => void; hold?: (on: boolean) => void; fresh?: boolean }) {
  const { providers } = useProviders();
  const [open, show] = useState(false);
  const setOpen = (on: boolean) => (show(on), hold(on));
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[role=menuitemcheckbox]:not(:disabled)")?.focus();
    box.current?.querySelector("[role=menu]")?.scrollIntoView?.({ block: "nearest" });
    const away = (e: PointerEvent) => void (!box.current?.contains(e.target as Node) && setOpen(false));
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const { places, home } = item;
  const called = (place: string) => (place === ALL ? tr("Везде") : spots.find((s) => s.place === place)?.name);
  const known = places.filter((p) => p === ALL || spots.some((s) => s.place === p));
  const now = fresh ? tr("Добавить") : known.length > 1 ? plural(known.length, "место", "места", "мест") : known[0] ? called(known[0])! : !home ? tr("Нигде") : item.readers.includes("*") ? called(home) ?? tr("Нигде") : tr("Дать всем");
  const everywhere = places.includes(ALL);
  const readers = providers.filter((p) => item.readers.includes(p.id)).map((p) => p.displayName).join(", ");
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape" || e.key === "Tab") { e.stopPropagation(); setOpen(false); main.current?.focus(); }
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const all = Array.from(box.current!.querySelectorAll<HTMLElement>("[role=menuitemcheckbox]:not(:disabled)"));
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <div ref={box} onKeyDown={keys} className="relative shrink-0">
      <button ref={main} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={fresh ? tr("Добавить «{0}»", item.name) : tr("Где работает «{0}»: {1}", item.name, now)} title={fresh ? tr("Выбрать, где он нужен") : tr("Где работает")} onClick={() => setOpen(!open)} className={cx("flex h-8 max-w-40 cursor-pointer items-center gap-1.5 rounded-full bg-foreground/[0.06] pl-3 pr-2.5 text-[13px] text-foreground hover:bg-foreground/10", focus)}>
        <span className="truncate">{now}</span>
        <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open ? (
        <div role="menu" aria-label={tr("Где работает «{0}»", item.name)} className="ws-menu absolute right-0 top-full z-30 mt-1.5 w-72 max-w-[78vw] rounded-xl p-1">
          {home && readers && !everywhere ? <p className="px-2 pb-1.5 pt-1 text-pretty text-xs text-foreground/80">{tr("Файл лежит на компьютере, его уже читают: {0}. Отметьте, где он нужен всем агентам.", readers)}</p> : null}
          <div className="max-h-[min(340px,46dvh)] overflow-y-auto">
            {spots.map((spot) => {
              const covered = (everywhere && spot.place !== ALL) || (home === spot.place && item.readers.includes("*"));
              const on = covered || places.includes(spot.place);
              return (
                <button key={spot.place} type="button" role="menuitemcheckbox" aria-checked={on} disabled={covered} onClick={() => { if (fresh) setOpen(false); set(toggled(places, spot.place, !on)); }} className={cx("flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg py-1 pr-2 text-left text-[13px] text-foreground outline-none hover:bg-foreground/7 focus-visible:bg-foreground/7 disabled:cursor-default disabled:opacity-60", spot.group ? "pl-8" : "pl-2")}>
                  <span aria-hidden className={cx("grid size-4 shrink-0 place-items-center rounded-[5px]", on ? "bg-foreground text-background" : "ring-1 ring-inset ring-foreground/45")}>{on ? <Icon name="Check" className="size-3" /> : null}</span>
                  <Sign spot={spot} size="size-[22px] rounded-[7px] text-xs" />
                  <span className="min-w-0 flex-1 truncate">{spot.name}</span>
                </button>
              );
            })}
          </div>
          <p className="border-t border-foreground/10 px-2 pb-1 pt-1.5 text-pretty text-xs text-foreground/80">{tr("Действует в новых чатах. Уже открытые узнают не сразу.")}</p>
        </div>
      ) : null}
    </div>
  );
}

function Row({ item, spot, spots, rpc, reload, hold }: { item: Item; spot: Spot | undefined; spots: readonly Spot[]; rpc: Rpc; reload: () => void; hold: (on: boolean) => void }) {
  const navigate = useBbNavigate();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const act = (deed: Promise<unknown>) => {
    setFailed(false);
    setBusy(true);
    void deed.then(() => reload(), () => setFailed(true)).finally(() => setBusy(false));
  };
  const own = item.home === null;
  if (leaving)
    return (
      <li className="flex flex-wrap items-center gap-3 rounded-xl bg-foreground/[0.05] px-3 py-2.5 text-sm text-foreground">
        <span className="min-w-48 flex-1">{tr("Убрать «{0}» отовсюду? Файлы тоже удалятся.", item.name)}</span>
        <button type="button" autoFocus onClick={() => setLeaving(false)} className={cx(button, focus)}>{tr("Оставить")}</button>
        <button type="button" onClick={() => (setLeaving(false), act(rpc.call("library_remove", { id: item.id })))} className={strong}>{tr("Убрать")}</button>
      </li>
    );
  const deeds: Deed[] = [
    { icon: "MessageSquare", words: tr("Начать чат"), run: () => navigate.toCompose({ ...(spot?.projectId ? { projectId: spot.projectId } : {}), initialPrompt: `${item.kind === "skill" ? tr("Используй скилл «{0}»:", item.name) : tr("Работай как агент «{0}»:", item.name)} `, focusPrompt: true }) },
    { icon: "Folder", words: tr("Показать в папке"), run: () => act(rpc.call("library_show", { id: item.id })) },
    ...(item.from ? [{ icon: "RotateCcw", words: tr("Обновить с GitHub"), run: () => act(rpc.call("library_add", { link: `https://github.com/${home(item.from!)}`, finds: [{ path: inside(item.from!), kind: item.kind }], places: [] })) }] : []),
    ...(own ? [{ icon: "X", words: tr("Убрать"), run: () => setLeaving(true) }] : []),
  ];
  return (
    <li className="flex min-h-[52px] items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-foreground/[0.03]">
      <div className="min-w-0 flex-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cx("block w-full min-w-0 cursor-pointer rounded text-left", focus)}>
          <span translate="no" className="block truncate text-sm font-semibold leading-5 text-foreground">{item.name}</span>
          <span translate="no" className={cx("block text-xs leading-4 text-foreground/80", open ? "text-pretty" : "truncate")}>{item.about}</span>
        </button>
        {open && item.from ? <button type="button" onClick={() => navigate.openUrl(page(item.from!))} className={cx(link, "mt-1 max-w-full truncate text-xs")}>{`github.com/${item.from}`}</button> : null}
        {failed ? <p role="alert" className="text-xs text-red-800 dark:text-red-300">{tr("Не получилось. Попробуйте ещё раз.")}</p> : null}
      </div>
      {busy ? <Icon name="LoaderCircle" className="size-4 shrink-0 text-foreground/75 motion-safe:animate-spin" /> : null}
      {item.places.length === 0 ? <Readers ids={item.readers} /> : null}
      <Where item={item} spots={spots} hold={hold} set={(places) => act(rpc.call("library_place", { id: item.id, places }))} />
      <Menu label={tr("Что можно сделать с «{0}»", item.name)} deeds={deeds} />
    </li>
  );
}
/** "owner/repo/folder/…" taken apart. */
const home = (from: string) => from.split("/").slice(0, 2).join("/");
const inside = (from: string) => from.split("/").slice(2).join("/");
const page = (from: string) => `https://github.com/${home(from)}${inside(from) ? `/tree/HEAD/${inside(from)}` : ""}`;

/** One thing that can be added here. */
interface Offer {
  key: string;
  name: string;
  about: string;
  sign: ReactNode;
  url?: string;
  here: boolean;
  add: () => Promise<unknown>;
}
function Offered({ offer: { name, about, sign, url }, bad, done, children }: { offer: Pick<Offer, "name" | "about" | "sign" | "url">; bad: boolean; done: boolean; children: ReactNode }) {
  const navigate = useBbNavigate();
  return (
    <li className="flex min-h-12 items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-foreground/[0.03]">
      <span translate="no" className="min-w-0 flex-1">
        {url ? <button type="button" title={tr("Посмотреть на сайте")} onClick={() => navigate.openUrl(url)} className={cx("block max-w-full cursor-pointer truncate rounded text-left text-sm font-medium leading-5 text-foreground underline-offset-[3px] hover:underline", focus)}>{name}</button> : <span className="block truncate text-sm font-medium leading-5 text-foreground">{name}</span>}
        <span className="block truncate text-xs leading-4 text-foreground/80">{about}</span>
        {bad ? <span role="alert" className="block text-xs text-red-800 dark:text-red-300">{tr("Не добавилось. Попробуйте ещё раз.")}</span> : null}
      </span>
      {sign}
      {done ? <span className="flex h-8 shrink-0 items-center gap-1.5 px-2 text-[13px] text-emerald-800 dark:text-emerald-300"><Icon name="Check" className="size-3.5" />{tr("Добавлен")}</span> : children}
    </li>
  );
}
const Installs = ({ count }: { count: number }) => <span title={tr("Установок: {0}", count)} className="flex items-center gap-1 text-xs tabular-nums text-foreground/75"><Icon name="Download" className="size-3.5" />{new Intl.NumberFormat(getLang(), { notation: "compact" }).format(count)}</span>;

/** The first few of a list, and the rest on a click. */
function Folded({ few, children }: { few: number; children: readonly ReactNode[] }) {
  const [long, setLong] = useState(false);
  const cut = children.length > few + 1;
  if (children.length === 0) return null;
  return (
    <>
      <ul className="-mx-2 mt-2">{cut && !long ? children.slice(0, few) : children}</ul>
      {cut ? <button type="button" aria-expanded={long} onClick={() => setLong(!long)} className={cx(link, "mt-1")}>{long ? tr("Свернуть") : tr("Ещё {0}", children.length - few)}</button> : null}
    </>
  );
}

/** Skills of the catalogue that the user has not got: the popular ones, or
 * those with the words the page is searched for. */
function Catalogue({ items, query, spots, rpc, reload }: { items: readonly Item[]; query: string; spots: readonly Spot[]; rpc: Rpc; reload: () => void }) {
  type Rows = Awaited<ReturnType<typeof rpc.call<"library_find">>>;
  const [found, setFound] = useState<{ words: string; rows: Rows | null } | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const words = query.trim();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => rpc.call("library_find", { query: words }).then((rows) => live && setFound({ words, rows }), () => live && setFound({ words, rows: null })), words ? PAUSE : 0);
    return () => ((live = false), clearTimeout(timer));
  }, [words, rpc]);
  const add = (key: string, places: string[]) => {
    setBusy(key);
    setBad(null);
    void rpc.call("library_add", { link: key, finds: [], places }).then(() => (setAdded((all) => [...all, key]), reload()), () => setBad(key)).finally(() => setBusy(null));
  };
  const names = new Set(items.map((i) => i.name.toLowerCase()));
  const rows = (found?.rows ?? []).filter((r) => added.includes(r.link) || !names.has(r.name.toLowerCase()));
  const ready = found?.words === words;
  return (
    <Card icon={<Icon name="Search" className="size-4" />} title={tr("Каталог")} about={words ? tr("Скиллы с такими словами, которых у вас ещё нет") : tr("Популярные скиллы, которых у вас ещё нет")} side={ready ? null : <Icon name="LoaderCircle" aria-label={tr("Ищу")} className="size-4 text-foreground/75 motion-safe:animate-spin" />}>
      <Folded key={words ? "found" : "popular"} few={words ? SOME : FEW}>
        {rows.map((r) => (
          <Offered key={r.link} offer={{ name: r.name, about: r.about ? `${r.repo}: ${r.about}` : r.repo, url: r.link, sign: <Installs count={r.installs} /> }} bad={bad === r.link} done={added.includes(r.link)}>
            {busy === r.link ? <Icon name="LoaderCircle" className="mx-5 size-4 shrink-0 text-foreground/75 motion-safe:animate-spin" /> : <Where fresh item={{ id: r.link, kind: "skill", name: r.name, about: r.about, places: [], home: null, readers: [], from: null }} spots={spots} set={(places) => add(r.link, places)} />}
          </Offered>
        ))}
      </Folded>
      {ready && rows.length === 0 ? <p className="mt-2.5 text-[13px] text-foreground/80">{found.rows ? tr("Ничего не нашлось.") : tr("Каталог не отвечает. Попробуйте ещё раз или вставьте ссылку на GitHub.")}</p> : null}
      <p className="mt-2.5 text-pretty text-xs text-foreground/80">{tr("Это инструкции, которым агент будет следовать. Берите их у тех, кому доверяете.")}</p>
    </Card>
  );
}

interface Shown {
  title: string;
  offers: Offer[];
  /** There are this many; more words narrow them down. */
  total: number;
  all?: () => Promise<unknown>;
  /** None of this kind, but so many of the other. */
  other?: number;
}

function Adding({ kind, spot, items, rpc, reload, close, turn, text, setText }: { kind: Kind; spot: Spot; items: readonly Item[]; rpc: Rpc; reload: () => void; close: () => void; turn: () => void; text: string; setText: (text: string) => void }) {
  const navigate = useBbNavigate();
  const [narrow, setNarrow] = useState("");
  const [many, setMany] = useState(false);
  const [found, setFound] = useState<Shown | "asking" | "failed" | null>("asking");
  const [busy, setBusy] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const asked = text.trim();
  const repo = asked.includes("/") ? parseLink(asked) : null;
  const add = (deed: () => Promise<unknown>, key: string) => {
    setBusy(key);
    setBad(null);
    void deed().then(() => (setAdded((all) => [...all, key]), reload()), () => setBad(key)).finally(() => setBusy(null));
  };
  const place = [spot.place];
  const known = (from: string) => items.some((i) => i.kind === kind && i.from === from && (i.places.includes(spot.place) || i.places.includes(ALL)));
  useEffect(() => {
    let live = true;
    setMany(false);
    if (asked.includes("/") && !repo) return setFound("failed");
    if (!repo && kind === "agent") return setFound(null);
    setFound("asking");
    const timer = setTimeout(
      () => {
        const answer: Promise<Shown> = repo
          ? rpc.call("library_look", { link: asked, kind, query: narrow }).then(({ repo: name, finds, total, other }) => ({
              title: name,
              total,
              other,
              offers: finds.map((f) => ({ key: f.path || name, name: f.name, about: f.about, sign: null, url: page([name, f.path].filter(Boolean).join("/")), here: known([name, f.path].filter(Boolean).join("/")), add: () => rpc.call("library_add", { link: asked, finds: [{ path: f.path, kind }], places: place }) })),
              ...(total > 1 && total <= 400 ? { all: () => rpc.call("library_add", { link: asked, finds: [], places: place, all: { kind, query: narrow } }) } : {}),
            }))
          : rpc.call("library_find", { query: asked }).then((rows) => ({
              title: asked ? tr("В каталоге") : tr("Популярное в каталоге"),
              total: rows.length,
              offers: rows.map((r) => ({ key: r.link, name: r.name, about: r.about ? `${r.repo}: ${r.about}` : r.repo, url: r.link, here: items.some((i) => i.kind === kind && i.name === r.name && i.from?.startsWith(`${r.repo}/`) && (i.places.includes(spot.place) || i.places.includes(ALL))), sign: <Installs count={r.installs} />, add: () => rpc.call("library_add", { link: r.link, finds: [], places: place }) })),
            }));
        answer.then((shown) => live && setFound(shown), () => live && setFound("failed"));
      },
      asked || narrow ? PAUSE : 0,
    );
    return () => ((live = false), clearTimeout(timer));
  }, [asked, narrow, kind, spot.place, rpc]);
  /** What the user has already, only not for this place. */
  const mine = repo || !asked ? [] : search(items.filter((i) => i.kind === kind && !i.places.includes(spot.place) && !i.places.includes(ALL)), asked).slice(0, 5);
  const shown = found && typeof found === "object" ? found : null;
  const row = (offer: Offer) => (
    <Offered key={offer.key} offer={offer} bad={bad === offer.key} done={offer.here || added.includes(offer.key)}>
      <button type="button" disabled={busy !== null} aria-label={tr("Добавить «{0}»", offer.name)} onClick={() => add(offer.add, offer.key)} className={cx(button, "shrink-0", focus)}>{busy === offer.key ? <Icon name="LoaderCircle" className="size-3.5 motion-safe:animate-spin" /> : tr("Добавить")}</button>
    </Offered>
  );
  const make = () =>
    navigate.toCompose({
      ...(spot.projectId ? { projectId: spot.projectId } : {}),
      initialPrompt: `${kind === "skill" ? tr("Помоги мне сделать скилл. Когда он будет готов, добавь его: bb workspace-ui add ПАПКА --for {0}", spot.said) : tr("Помоги мне сделать готового агента. Когда он будет готов, добавь его: bb workspace-ui add ФАЙЛ.md --for {0}", spot.said)}\n${kind === "skill" ? tr("Что он должен уметь:") : tr("Кто он и что делает:")} `,
      focusPrompt: true,
    });
  return (
    <div className="mt-3 border-t border-foreground/10 pt-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input autoFocus type="text" value={text} onChange={(e) => (setText(e.target.value), setNarrow(""))} onKeyDown={(e) => e.key === "Escape" && close()} maxLength={400} aria-label={kind === "skill" ? tr("Найти скилл или вставить ссылку на GitHub") : tr("Найти агента или вставить ссылку на GitHub")} placeholder={kind === "skill" ? tr("Найти скилл или вставить ссылку на GitHub") : tr("Найти агента или вставить ссылку на GitHub")} className={cx(field, "flex-[1_1_280px]")} />
        <button type="button" onClick={make} className={link}>{tr("Сделать свой")}</button>
      </div>
      {mine.length > 0 ? (
        <>
          <h4 className="mt-3.5 text-[13px] font-semibold text-foreground">{tr("Уже есть у вас")}</h4>
          <ul className="-mx-2 mt-1">{mine.map((i) => row({ key: i.id, name: i.name, about: i.about, sign: <Readers ids={i.readers} />, here: false, add: () => rpc.call("library_place", { id: i.id, places: toggled(i.places, spot.place, true) }) }))}</ul>
        </>
      ) : null}
      {found === "asking" ? <p role="status" className="mt-3.5 flex items-center gap-2 text-[13px] text-foreground/80"><Icon name="LoaderCircle" className="size-3.5 motion-safe:animate-spin" />{repo ? tr("Смотрю, что в репозитории") : tr("Ищу")}</p> : null}
      {found === "failed" ? <p role="alert" className="mt-3.5 text-[13px] text-red-800 dark:text-red-300">{asked.includes("/") ? tr("Не открылось. Нужна ссылка на репозиторий GitHub, к которому у вас есть доступ.") : tr("Каталог не отвечает. Попробуйте ещё раз или вставьте ссылку на GitHub.")}</p> : null}
      {shown ? (
        <>
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h4 className="text-[13px] font-semibold text-foreground">{shown.title}{repo && shown.total > 0 ? <span className="ml-1.5 font-normal tabular-nums text-foreground/75">{shown.total}</span> : null}</h4>
            {shown.other !== undefined && (shown.total > SOME || narrow) ? <input type="text" value={narrow} onChange={(e) => setNarrow(e.target.value)} maxLength={100} aria-label={tr("Найти в этом репозитории")} placeholder={tr("Найти в этом репозитории")} className={cx(field, "h-8 flex-[1_1_180px] sm:max-w-64")} /> : null}
            {shown.all ? <button type="button" disabled={busy !== null} onClick={() => add(shown.all!, "all")} className={cx(link, "flex items-center gap-1.5 disabled:cursor-default")}>{busy === "all" ? <Icon name="LoaderCircle" className="size-3.5 motion-safe:animate-spin" /> : null}{tr("Добавить все: {0}", shown.total)}</button> : null}
          </div>
          {bad === "all" ? <p role="alert" className="mt-1 text-xs text-red-800 dark:text-red-300">{tr("Не добавилось. Попробуйте ещё раз.")}</p> : null}
          {shown.offers.length > 0 ? <ul className="-mx-2 mt-1">{(many ? shown.offers : shown.offers.slice(0, SOME)).map((o) => row(added.includes("all") ? { ...o, here: true } : o))}</ul> : <p className="mt-1.5 text-[13px] text-foreground/80">{narrow || !repo ? tr("Ничего не нашлось.") : kind === "skill" ? tr("Здесь нет скиллов.") : tr("Здесь нет готовых агентов.")}</p>}
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
            {!many && shown.offers.length > SOME ? <button type="button" onClick={() => setMany(true)} className={link}>{tr("Ещё {0}", shown.offers.length - SOME)}</button> : null}
            {many && shown.total > shown.offers.length ? <span className="text-xs text-foreground/80">{tr("Остальные найдутся по словам.")}</span> : null}
            {shown.other ? <button type="button" onClick={turn} className={link}>{kind === "skill" ? tr("Здесь есть и готовые агенты: {0}", shown.other) : tr("Здесь есть и скиллы: {0}", shown.other)}</button> : null}
          </div>
        </>
      ) : null}
      <p className="mt-3 text-pretty text-xs text-foreground/80">{tr("Это инструкции, которым агент будет следовать. Берите их у тех, кому доверяете.")}</p>
    </div>
  );
}

const chosen = "h-8 cursor-pointer rounded-full px-3.5 text-[13px] text-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:shadow-sm";

export function SkillsPage({ subPath }: { subPath: string }) {
  const lang = useLang();
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const spots = useSpots();
  const [side, asked = ""] = subPath.split("/");
  const kind: Kind = side === "agents" ? "agent" : "skill";
  /** Narrowed to one place: what is its own, then what reaches it from above. */
  const one = spots.find((s) => s.place === decodeURIComponent(asked));
  const [all, setAll] = useState<{ items: Item[]; plugins: { name: string; about: string }[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const load = useCallback(() => void rpc.call("library", null).then((found) => (setAll(found), setFailed(false)), () => setFailed(true)), [rpc]);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);
  useRealtime("library", load);
  const open = (place: string | null) => (setAdding(place), setText(""));
  const go = (to: Kind, place?: string) => {
    const next = pageOf(to, place);
    navigate.toPluginPanel("skills", next ? { subPath: next } : undefined);
  };
  const turn = (to: Kind) => go(to, one?.place);
  const own = (all?.items ?? []).filter((i) => i.kind === kind);
  /** The words of the search go to the catalogue too. */
  const wide = kind === "skill" && !one;
  const seen = query.trim() ? search(own, query) : [...own].sort((a, b) => a.name.localeCompare(b.name));
  /** While its list of places is open, a row keeps to where it was. */
  const [held, setHeld] = useState<Pick<Item, "id" | "places"> | null>(null);
  // Let go a moment later: a click that closes the list must find its button
  // where it was.
  const hold = ({ id, places }: Item, on: boolean) => (on ? setHeld({ id, places }) : void setTimeout(() => setHeld((now) => (now?.id === id ? null : now)), 200));
  const placesOf = (i: Item) => (held?.id === i.id ? held.places : i.places);
  const at = (place: string) => seen.filter((i) => placesOf(i).includes(place) || i.home === place);
  const full = one ? [one.place, one.group, ALL].flatMap((p) => spots.find((s) => s.place === p) ?? []).filter((s, i, list) => list.indexOf(s) === i) : spots.filter((s) => (s.place === ALL && !(wide && query.trim())) || s.place === adding || at(s.place).length > 0);
  const empty = query.trim() || one ? [] : spots.filter((s) => !full.includes(s));
  const idle = seen.filter((i) => i.home === null && !placesOf(i).some((p) => spots.some((s) => s.place === p)));
  const few = query.trim() || one ? SOME : FEW;
  const list = (rows: readonly Item[], spot?: Spot) => (
    <Folded key={kind} few={few}>
      {rows.map((item) => <Row key={item.id} item={item} spot={spot} spots={spots} rpc={rpc} reload={load} hold={(on) => hold(item, on)} />)}
    </Folded>
  );
  const plugins = wide ? search(all?.plugins ?? [], query) : [];
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="mx-auto w-full max-w-[880px] space-y-4">
        <div>
          <h2 className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xl font-semibold text-foreground">{one ? <><Sign spot={one} size="size-8 rounded-lg text-sm" /><span className="min-w-0 truncate">{one.name}</span><button type="button" onClick={() => go(kind)} className={cx(button, focus)}>{tr("Показать все места")}</button></> : kind === "skill" ? tr("Чему научены агенты") : tr("Кого можно позвать на помощь")}</h2>
          <p className={cx("max-w-prose text-pretty text-sm text-foreground/80", one ? "mt-2" : "mt-1")}>{kind === "skill" ? tr("Скилл учит агентов делать одно дело так, как нужно вам. Проект получает свои скиллы, скиллы своей группы и те, что включены везде.") : tr("Готовый агент: роль с инструкцией, например тестировщик или дизайнер. Чат сам берёт подходящего, когда раздаёт работу. Проект получает своих агентов, агентов своей группы и тех, кто включён везде.")}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label={tr("Что показать")} className="flex rounded-full bg-foreground/[0.06] p-0.5">
            {(["skill", "agent"] as const).map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => turn(k)} className={cx(chosen, focus)}>{k === "skill" ? tr("Скиллы") : tr("Готовые агенты")}</button>)}
          </div>
          {wide || own.length > FEW ? <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100} aria-label={wide ? tr("Найти скилл") : tr("Найти среди своих")} placeholder={wide ? tr("Найти скилл") : tr("Найти среди своих")} className={cx(field, "w-full sm:w-56")} /> : null}
        </div>
        {failed && !all ? (
          <div role="alert" className="ws-glass flex flex-wrap items-center justify-between gap-3 rounded-xl px-[18px] py-3 text-sm text-foreground">
            {tr("Не удалось узнать, что установлено.")}
            <button type="button" onClick={load} className={cx(button, focus)}>{tr("Загрузить ещё раз")}</button>
          </div>
        ) : null}
        {all || failed ? null : <p role="status" className="px-1 text-sm text-foreground/80">{tr("Загружаю")}…</p>}
        {all ? (
          <>
            {full.map((spot) => (
              <Card key={spot.place} icon={<Sign spot={spot} size="size-8 rounded-lg text-sm" />} title={spot.name} about={spot.about} side={<button type="button" aria-expanded={adding === spot.place} onClick={() => open(adding === spot.place ? null : spot.place)} className={cx(button, "flex items-center gap-1.5", focus)}>{adding === spot.place ? tr("Закрыть") : <><Icon name="Plus" className="size-3.5" />{tr("Добавить")}</>}</button>}>
                {adding === spot.place ? <Adding key={kind} kind={kind} spot={spot} items={own} rpc={rpc} reload={load} close={() => open(null)} turn={() => turn(kind === "skill" ? "agent" : "skill")} text={text} setText={setText} /> : null}
                <div className={adding === spot.place && at(spot.place).length > 0 ? "mt-3.5 border-t border-foreground/10" : undefined}>{list(at(spot.place), spot)}</div>
                {at(spot.place).length === 0 && adding !== spot.place ? <p className="mt-2.5 text-[13px] text-foreground/80">{query.trim() ? tr("Ничего не нашлось.") : tr("Пока пусто.")}</p> : null}
              </Card>
            ))}
            {idle.length > 0 && !one ? <Card icon={<Icon name="EyeOff" fallback="X" className="size-4" />} title={tr("Нигде не включены")} about={tr("Отметьте, где они нужны, или уберите совсем")}>{list(idle)}</Card> : null}
            {empty.length > 0 ? (
              <section aria-label={tr("Добавить в группу или проект")} className="px-1">
                <h3 className="text-[13px] font-semibold text-foreground">{tr("Добавить в группу или проект")}</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {empty.map((spot) => (
                    <li key={spot.place} className="min-w-0">
                      <button type="button" onClick={() => open(spot.place)} className={cx("ws-glass flex h-10 max-w-64 cursor-pointer items-center gap-2.5 rounded-xl pl-2 pr-3 text-[13px] font-medium text-foreground hover:bg-foreground/[0.06]", focus)}>
                        <Sign spot={spot} size="size-6 rounded-md text-xs" />
                        <span className="truncate">{spot.name}</span>
                        <Icon name="Plus" className="size-3.5 shrink-0 text-foreground/75" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {wide && adding === null ? <Catalogue items={own} query={query} spots={spots} rpc={rpc} reload={load} /> : null}
            {plugins.length > 0 ? (
              <Card icon={<Icon name="Puzzle" fallback="Plug02" className="size-4" />} title={tr("От bb и его плагинов")} about={tr("Работают везде, пока включён сам плагин")}>
                <Folded few={few}>
                  {plugins.map((p) => (
                    <li key={p.name} translate="no" className="rounded-xl px-2 py-1.5">
                      <span className="block truncate text-sm font-medium leading-5 text-foreground">{p.name}</span>
                      <span title={p.about} className="block truncate text-xs leading-4 text-foreground/80">{p.about}</span>
                    </li>
                  ))}
                </Folded>
              </Card>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
