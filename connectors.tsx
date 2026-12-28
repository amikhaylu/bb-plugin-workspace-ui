/** The services agents can reach: mail, tables, design files. Everything about
 * them is done here: adding, signing in, switching off, giving one to every
 * agent. Keys alone are entered on bb's own page. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_useProviders as useProviders, useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { button } from "./agent";
import { plainName, READY, serviceAt } from "./catalog";
import { COLORS } from "./colors";
import { useLang } from "./follow";
import { plural, tr } from "./lang";
import { LOGOS } from "./logos";
import type { Plugs, PlugState } from "./plugs";
import type { rpcContract } from "./server";
import { cx, focus, Menu, Switch } from "./ui";

/** bb's own page of shared connections. */
const LIST = "/settings/plugins/bb--mcp-gateway";
export const link = cx("cursor-pointer rounded text-[13px] font-medium text-foreground underline decoration-foreground/40 underline-offset-[3px] hover:decoration-foreground", focus);
export const strong = cx("ws-press flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-foreground px-4 text-[13px] font-semibold text-background hover:bg-foreground/85 disabled:cursor-default disabled:opacity-60", focus);
const chip = "flex h-10 max-w-full items-center rounded-xl bg-foreground/[0.05] text-[13px] font-medium text-foreground";
export const field = cx("ws-field h-9 min-w-0 rounded-[10px] px-3 text-[13px] text-foreground placeholder:text-foreground/75", focus);
/** Shown at once; the others are a click away. */
const FEW = 8;
const AGAIN = 3_000;
const PATIENCE = 5 * 60_000;

type Shared = NonNullable<Plugs["shared"]>[number];
type Known = PlugState | "asking" | undefined;

/** A service without a sign of its own keeps one colour wherever it is named. */
const colorOf = (name: string) => COLORS[[...plainName(name)].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7) % COLORS.length]!;

export function Logo({ name, size = "size-6 rounded-md", glyph = "size-4" }: { name: string; size?: string; glyph?: string }) {
  const own = LOGOS[plainName(name)];
  if (!own) return <span aria-hidden className={cx("grid shrink-0 place-items-center text-xs font-semibold text-white", size)} style={{ background: colorOf(name) }}>{[...name][0]?.toUpperCase()}</span>;
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center bg-white ring-1 ring-black/10", size)}>
      <svg viewBox="0 0 24 24" fill={own[0]} className={glyph}><path d={own[1]} /></svg>
    </span>
  );
}

export function Card({ icon, title, about, children, side }: { icon: ReactNode; title: string; about: string; children?: ReactNode; side?: ReactNode }) {
  return (
    <section aria-label={title} className="ws-glass rounded-xl px-[18px] pb-[18px] pt-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-foreground/[0.07] text-foreground">{icon}</span>
        <div className="min-w-48 flex-1">
          <h3 className="text-[15px] font-semibold leading-5 text-foreground">{title}</h3>
          <p className="text-pretty text-xs text-foreground/80">{about}</p>
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

const toolsWord = (n: number) => plural(n, "инструмент", "инструмента", "инструментов");

/** One connection of bb's list: what it is, whether it answers, and all that
 * can be done with it. */
function Row({ service, rpc, reload, start, fresh }: { service: Shared; rpc: ReturnType<typeof useRpc<typeof rpcContract>>; reload: () => Promise<void>; start: (name: string) => void; fresh?: PlugState }) {
  const navigate = useBbNavigate();
  const { id, name, on } = service;
  const [known, setKnown] = useState<Known>(fresh);
  const [waits, setWaits] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const check = useCallback(
    (quiet = false) => {
      if (!quiet) setKnown("asking");
      return rpc.call("plug_check", { id }).then(
        (state) => (here.current && setKnown(state), state),
        () => (here.current && setKnown({ state: "down", tools: 0 }), undefined),
      );
    },
    [rpc, id],
  );
  useEffect(() => {
    if (on && known === undefined) void check();
  }, [on, known, check]);
  // The user signs in on the service's own page: the row notices by itself.
  useEffect(() => {
    if (!waits) return;
    const until = Date.now() + PATIENCE;
    const timer = setInterval(() => {
      if (Date.now() > until) return setWaits(false);
      void check(true).then((s) => here.current && s && s.state !== "sign_in" && setWaits(false));
    }, AGAIN);
    return () => clearInterval(timer);
  }, [waits, check]);

  const turn = (next: boolean) => {
    setTrouble(null);
    rpc.call("plug_set", { id, on: next }).then(reload, () => setTrouble(tr("Не получилось. Попробуйте ещё раз.")));
  };
  const login = () => {
    setTrouble(null);
    rpc.call("plug_login", { id, origin: location.origin }).then(
      (url) => {
        if (!url) return setTrouble(tr("Этому сервису нужны данные приложения: их вводят в настройках bb."));
        setWaits(true);
        navigate.openUrl(url);
      },
      () => setTrouble(tr("Страница входа не открылась. Попробуйте ещё раз.")),
    );
  };
  const state = known === "asking" || known === undefined ? undefined : known.state;
  const words = !on
    ? tr("Выключен")
    : waits
      ? tr("Войдите на странице сервиса, она открылась в браузере")
      : state === undefined
        ? tr("Проверяю")
        : { works: known && known !== "asking" ? tr("Работает, {0}", toolsWord(known.tools)) : "", sign_in: tr("Нужно войти"), key: tr("Нужен ключ"), down: tr("Не отвечает") }[state];
  const tone = !on || state === undefined ? "text-foreground/75" : state === "works" ? "text-emerald-800 dark:text-emerald-300" : state === "down" ? "text-red-800 dark:text-red-300" : "text-amber-800 dark:text-amber-300";
  if (leaving)
    return (
      <li className="flex flex-wrap items-center gap-3 rounded-xl bg-foreground/[0.05] px-3 py-2.5 text-sm text-foreground">
        <span className="min-w-48 flex-1">{tr("Убрать «{0}» у всех агентов? Сам сервис и данные в нём останутся.", name)}</span>
        <button type="button" autoFocus onClick={() => setLeaving(false)} className={cx(button, focus)}>{tr("Оставить")}</button>
        <button type="button" onClick={() => rpc.call("plug_remove", { id }).then(reload, () => (setLeaving(false), setTrouble(tr("Не получилось. Попробуйте ещё раз."))))} className={strong}>{tr("Убрать")}</button>
      </li>
    );
  return (
    <li className="flex min-h-[52px] items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-foreground/[0.03]">
      <button type="button" disabled={!on} title={on ? tr("Начать чат с этим сервисом") : undefined} onClick={() => start(name)} className={cx("flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left disabled:cursor-default", focus)}>
        <span className={on ? undefined : "opacity-50"}><Logo name={service.kind ?? name} size="size-9 rounded-[10px]" glyph="size-[22px]" /></span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold leading-5 text-foreground">{name}</span>
          <span className={cx("block text-pretty text-xs leading-4", trouble ? "text-red-800 dark:text-red-300" : tone)}>{trouble ?? words}</span>
        </span>
      </button>
      {on && state === "sign_in" && !waits ? <button type="button" onClick={login} className={strong}>{tr("Войти")}</button> : null}
      {on && state === "key" ? <a href={LIST} className={link}>{tr("Ввести ключ")}</a> : null}
      <Switch on={on} set={turn} name={tr("{0}: доступен агентам", name)} />
      <Menu
        label={tr("Что можно сделать с «{0}»", name)}
        deeds={[
          ...(on ? [{ icon: "MessageSquare" as const, words: tr("Начать чат"), run: () => start(name) }, { icon: "Check" as const, words: tr("Проверить ещё раз"), run: () => void check() }] : []),
          { icon: "X" as const, words: tr("Убрать"), run: () => setLeaving(true) },
        ]}
      />
    </li>
  );
}

/** What is connected with one click, and a place for any other address. */
function Adding({ have, add, busy }: { have: readonly Shared[]; add: (name: string, url?: string) => Promise<boolean>; busy: string | null }) {
  const [all, setAll] = useState(false);
  const [other, setOther] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [wrong, setWrong] = useState(false);
  const free = READY.filter((ready) => !have.some((s) => s.kind === ready));
  const send = (e: FormEvent) => {
    e.preventDefault();
    setWrong(false);
    void add(name.trim() || serviceAt(url.trim()) || new URL(url).hostname, url.trim()).then((done) => (done ? (setOther(false), setName(""), setUrl("")) : setWrong(true)));
  };
  return (
    <div className="mt-4 border-t border-foreground/10 pt-3.5">
      <h4 className="text-[13px] font-semibold text-foreground">{tr("Добавить сервис")}</h4>
      <ul className="mt-2 flex flex-wrap gap-2">
        {(all ? free : free.slice(0, FEW)).map((ready) => (
          <li key={ready}>
            <button type="button" disabled={busy !== null} onClick={() => void add(ready)} className={cx(chip, "cursor-pointer gap-2.5 pl-2 pr-3 hover:bg-foreground/[0.1] disabled:cursor-default", busy !== null && busy !== ready && "opacity-60", focus)}>
              <Logo name={ready} />
              {ready}
              {busy === ready ? <Icon name="LoaderCircle" className="size-3.5 motion-safe:animate-spin" /> : <Icon name="Plus" className="size-3.5 text-foreground/75" />}
            </button>
          </li>
        ))}
        <li className="flex items-center gap-4 pl-1.5">
          {free.length > FEW ? <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={link}>{all ? tr("Свернуть") : tr("Ещё {0}", free.length - FEW)}</button> : null}
          <button type="button" aria-expanded={other} onClick={() => setOther(!other)} className={link}>{tr("Другой, по адресу")}</button>
        </li>
      </ul>
      {other ? (
        <form onSubmit={send} className="mt-3 flex flex-wrap items-start gap-2">
          <input autoFocus required type="url" value={url} onChange={(e) => setUrl(e.target.value)} aria-label={tr("Адрес MCP")} aria-invalid={wrong || undefined} placeholder="https://mcp.example.com/mcp" className={cx(field, "flex-[2_1_260px]")} />
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label={tr("Название")} placeholder={tr("Название")} className={cx(field, "flex-[1_1_140px]")} />
          <button type="submit" disabled={busy !== null} className={strong}>{tr("Подключить")}</button>
          <p className={cx("w-full text-pretty text-xs", wrong ? "text-red-800 dark:text-red-300" : "text-foreground/80")}>
            {wrong ? tr("Адрес не подошёл. Нужен адрес MCP из справки сервиса, без ключа внутри.") : tr("Адрес есть в справке сервиса, в разделе про MCP. Ключ в адрес не вставляйте: его вводят в настройках bb.")}
          </p>
        </form>
      ) : null}
    </div>
  );
}

export function ConnectorsPage() {
  const lang = useLang();
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { providers } = useProviders();
  const [plugs, setPlugs] = useState<Plugs | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** What was just added is known already: it need not be asked again. */
  const fresh = useRef(new Map<string, PlugState>());
  const load = useCallback(
    () =>
      rpc.call("plugs", null).then(
        (found) => (setPlugs(found), setFailed(false)),
        () => setFailed(true),
      ),
    [rpc],
  );
  useEffect(() => {
    void load();
    // Back from bb's settings or from claude.ai: the list may have grown.
    const again = () => void load();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [load]);
  const start = (name: string) => navigate.toCompose({ initialPrompt: `${tr("Используй {0}:", name)} `, focusPrompt: true });
  const run = async (key: string, deed: () => Promise<(PlugState & { id: string }) | boolean | null>) => {
    setBusy(key);
    setNote(null);
    try {
      const done = await deed();
      if (done && typeof done === "object") fresh.current.set(done.id, { state: done.state, tools: done.tools });
      await load();
      return Boolean(done);
    } catch {
      return false;
    } finally {
      setBusy(null);
    }
  };
  const add = (name: string, url?: string) =>
    run(url ?? name, () => rpc.call("plug_add", url ? { name, url } : { name })).then((done) => {
      if (!done && !url) setNote(tr("{0} не подключился. Попробуйте ещё раз.", name));
      return done;
    });
  const share = (agent: string, name: string, cloud: boolean) =>
    void run(`${agent}/${name}`, () => rpc.call("plug_share", { agent, name, cloud })).then((done) => !done && setNote(tr("{0} не подключился. Попробуйте ещё раз.", name)));
  const shared = plugs?.shared;
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="mx-auto w-full max-w-[880px] space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-foreground">{tr("Сервисы, с которыми работают агенты")}</h2>
          <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">{tr("Коннекторы ещё называют MCP. Через них агенты работают с почтой, таблицами, макетами и другими сервисами.")}</p>
        </div>
        {(failed && !plugs) || note ? (
          <div role="alert" className="ws-glass flex flex-wrap items-center justify-between gap-3 rounded-xl px-[18px] py-3 text-sm text-foreground">
            {note ?? tr("Не удалось узнать, что подключено.")}
            <button type="button" onClick={() => (note ? setNote(null) : void load())} className={cx(button, focus)}>{note ? tr("Понятно") : tr("Загрузить ещё раз")}</button>
          </div>
        ) : null}
        {plugs || failed ? null : <p role="status" className="px-1 text-sm text-foreground/80">{tr("Загружаю")}…</p>}
        {plugs ? (
          <>
            <Card
              icon={<Icon name="Plug02" className="size-4" />}
              title={tr("Для всех агентов")}
              about={shared === null ? tr("Подключаете сервис один раз, и он есть в любом чате: Claude Code, Codex, OpenCode. Сейчас это выключено.") : tr("Подключаете сервис один раз, и он есть в любом чате: Claude Code, Codex, OpenCode.")}
              side={shared === null ? <button type="button" disabled={busy !== null} onClick={() => void run("on", () => rpc.call("plugs_on", null)).then((done) => !done && setNote(tr("Не включилось. Попробуйте ещё раз.")))} className={strong}>{busy === "on" ? tr("Включаю") : tr("Включить")}</button> : undefined}
            >
              {shared ? (
                <>
                  {shared.length > 0 ? <ul className="-mx-2 mt-2.5">{shared.map((s) => <Row key={s.id} service={s} rpc={rpc} reload={load} start={start} fresh={fresh.current.get(s.id)} />)}</ul> : null}
                  <Adding have={shared} add={add} busy={busy} />
                </>
              ) : null}
            </Card>
            {plugs.agents.map((agent) => {
              const { name } = agent;
              const far = agent.services.some((s) => s.cloud);
              return (
                <Card
                  key={agent.id}
                  icon={<ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === agent.id) ?? { id: agent.id }} fallback="Bot" className="size-4" />}
                  title={tr("Только у {0}", name)}
                  about={agent.services.some((s) => s.share) ? tr("Нажмите на сервис, чтобы начать с ним чат. Плюс даёт его всем агентам.") : tr("Нажмите на сервис, чтобы начать с ним чат.")}
                  side={far ? <button type="button" onClick={() => navigate.openUrl("https://claude.ai/settings/connectors")} className={link}>{tr("Открыть claude.ai")}</button> : undefined}
                >
                  <ul className="mt-3.5 flex flex-wrap gap-2">
                    {agent.services.map((s) => (
                      <li key={s.name} className={cx(chip, "min-w-0")}>
                        <button type="button" title={tr("Начать чат с этим сервисом")} onClick={() => start(s.name)} className={cx("flex h-10 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl pl-2 hover:bg-foreground/[0.06]", s.share ? "pr-2" : "pr-3.5", focus)}>
                          <Logo name={s.name} />
                          <span className="truncate">{s.name}</span>
                        </button>
                        {s.share ? (
                          <button type="button" disabled={busy !== null} aria-label={tr("Дать «{0}» всем агентам", s.name)} title={tr("Дать «{0}» всем агентам", s.name)} onClick={() => share(name, s.name, s.cloud)} className={cx("grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-foreground/75 hover:bg-foreground/[0.08] hover:text-foreground disabled:cursor-default", focus)}>
                            <Icon name={busy === `${name}/${s.name}` ? "LoaderCircle" : "Plus"} className={cx("size-3.5", busy === `${name}/${s.name}` && "motion-safe:animate-spin")} />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
            {shared ? <p className="px-1 text-xs text-foreground/80">{tr("Ключи и доступ по проектам:")} <a href={LIST} className={cx(link, "text-xs")}>{tr("настройки bb")}</a></p> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
