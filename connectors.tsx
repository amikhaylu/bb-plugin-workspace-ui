/** The services agents can reach: mail, tables, design files. A service is a
 * way into a chat; keys and addresses stay in bb's and the agents' settings. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_useProviders as useProviders, useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { button } from "./agent";
import { COLORS } from "./colors";
import { useLang } from "./follow";
import { tr } from "./lang";
import type { Plugs } from "./plugs";
import type { rpcContract } from "./server";
import { cx, focus } from "./ui";

/** bb's own page of shared connections, and the switch that turns it on. */
const LIST = "/settings/plugins/bb--mcp-gateway";
const link = cx("cursor-pointer rounded text-[13px] font-medium text-foreground underline decoration-foreground/40 underline-offset-[3px] hover:decoration-foreground", focus);

/** A service keeps its colour wherever it is named. */
const colorOf = (name: string) => COLORS[[...name.toLowerCase()].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7) % COLORS.length]!;

function Service({ name, off, start }: { name: string; off?: boolean; start: (name: string) => void }) {
  return (
    <li className="min-w-0 max-w-full">
      <button
        type="button"
        disabled={off}
        title={off ? tr("Выключен в настройках bb") : tr("Начать чат с этим сервисом")}
        onClick={() => start(name)}
        className={cx("flex h-10 max-w-full cursor-pointer items-center gap-2.5 rounded-xl bg-foreground/[0.05] pl-2 pr-3.5 text-[13px] font-medium text-foreground hover:bg-foreground/[0.1] disabled:cursor-default disabled:opacity-60", focus)}
      >
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold text-white" style={{ background: colorOf(name) }}>{[...name][0]?.toUpperCase()}</span>
        <span className="truncate">{name}</span>
      </button>
    </li>
  );
}

function Group({ icon, title, about, services, start, children }: { icon: ReactNode; title: string; about: string; services: readonly { name: string; on: boolean }[]; start: (name: string) => void; children?: ReactNode }) {
  return (
    <section aria-label={title} className="ws-glass rounded-xl px-[18px] pb-[18px] pt-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-foreground/[0.07] text-foreground">{icon}</span>
        <div className="min-w-48 flex-1">
          <h3 className="text-[15px] font-semibold leading-5 text-foreground">{title}</h3>
          <p className="text-pretty text-xs text-foreground/80">{about}</p>
        </div>
        {children}
      </div>
      {services.length > 0 ? <ul className="mt-3.5 flex flex-wrap gap-2">{services.map((s) => <Service key={s.name} name={s.name} off={!s.on} start={start} />)}</ul> : null}
    </section>
  );
}

export function ConnectorsPage() {
  const lang = useLang();
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { providers } = useProviders();
  const [plugs, setPlugs] = useState<Plugs | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    rpc.call("plugs", null).then(
      (found) => (setPlugs(found), setFailed(false)),
      () => setFailed(true),
    );
  }, [rpc]);
  useEffect(() => {
    load();
    // Back from bb's settings or from claude.ai: the list may have grown.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);
  const write = (initialPrompt: string) => navigate.toCompose({ initialPrompt, focusPrompt: true });
  const start = (name: string) => write(`${tr("Используй {0}:", name)} `);
  const all = (names: readonly string[]) => names.map((name) => ({ name, on: true }));
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6" translate={lang === "en" ? "no" : undefined}>
      <div className="mx-auto w-full max-w-[880px] space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-foreground">{tr("Сервисы, с которыми работают агенты")}</h2>
          <p className="mt-1 max-w-prose text-pretty text-sm text-foreground/80">{tr("Коннектор (MCP) открывает агенту почту, таблицы, макеты и другие сервисы. Нажмите на сервис, чтобы начать с ним чат.")}</p>
        </div>
        {failed && !plugs ? (
          <div role="alert" className="ws-glass flex flex-wrap items-center justify-between gap-3 rounded-xl px-[18px] py-3 text-sm text-foreground">
            {tr("Не удалось узнать, что подключено.")}
            <button type="button" onClick={load} className={cx(button, focus)}>{tr("Загрузить ещё раз")}</button>
          </div>
        ) : null}
        {plugs ? (
          <>
            <Group
              icon={<Icon name="Plug02" className="size-4" />}
              title={tr("Для всех агентов")}
              about={plugs.shared === null ? tr("Подключаете один раз, и сервис есть у любого агента. В bb это пока выключено: включите «Подключения MCP» в экспериментах.") : plugs.shared.length > 0 ? tr("Подключены в bb один раз и есть в любом чате.") : tr("Подключаете один раз, и сервис есть в любом чате. Пока здесь пусто.")}
              services={plugs.shared ?? []}
              start={start}
            >
              {plugs.shared === null ? (
                <button type="button" onClick={() => navigate.experimental_toSettings({ section: "experiments" })} className={cx(button, focus)}>{tr("Открыть эксперименты")}</button>
              ) : (
                <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {/* A plain link: bb opens it in place, and there is no call for another plugin's settings. */}
                  <a href={LIST} className={link}>{tr("Настроить")}</a>
                  <button type="button" onClick={() => write(`${tr("Подключи к bb для всех агентов сервис:")} `)} className={cx(button, focus)}>{tr("Подключить сервис")}</button>
                </span>
              )}
            </Group>
            {plugs.agents.map((agent) => {
              const { name } = agent;
              return (
                <Group
                  key={agent.id}
                  icon={<ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === agent.id) ?? { id: agent.id }} fallback="Bot" className="size-4" />}
                  title={name}
                  about={agent.cloud.length > 0 ? tr("Только для чатов на {0}. Часть подключена на claude.ai: работают ли они сейчас, видно там.", name) : tr("Только для чатов на {0}: подключены в его настройках.", name)}
                  services={all([...new Set([...agent.cloud, ...agent.own])])}
                  start={start}
                >
                  {agent.cloud.length > 0 ? <button type="button" onClick={() => navigate.openUrl("https://claude.ai/settings/connectors")} className={link}>{tr("Открыть claude.ai")}</button> : null}
                </Group>
              );
            })}
          </>
        ) : null}
      </div>
    </div>
  );
}
