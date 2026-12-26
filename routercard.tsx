import { locale, tr } from "./lang";
import { useCallback, useEffect, useState } from "react";
import { experimental_Icon as Icon, experimental_ProviderIcon as ProviderIcon, experimental_useProviders as useProviders, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { modelName } from "./modelname";
import { choiceOf, defaults, keyOf, NOTHING_CHANGED, type CatalogModel, type CatalogProvider, type Choice, type RouterSettings } from "./router";
import type { rpcContract } from "./server";
import { cx, focus } from "./ui";

/** Models a main chat may give to its agents: which, and what for. */
export function RouterCard() {
  const rpc = useRpc<typeof rpcContract>();
  const [settings, setSettings] = useState<RouterSettings>(NOTHING_CHANGED);
  const [catalog, setCatalog] = useState<CatalogProvider[] | "loading" | "failed">("loading");
  const [used, setUsed] = useState<Record<string, number>>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    rpc.call("router_get", null).then(setSettings, () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("router", load);
  const list = useCallback(() => {
    setCatalog("loading");
    rpc.call("router_catalog", null).then(setCatalog, () => setCatalog("failed"));
  }, [rpc]);
  useEffect(list, [list]);
  useEffect(() => {
    // Without an answer the list simply does not count.
    if (settings.on && open) rpc.call("router_used", null).then(setUsed, () => undefined);
  }, [rpc, settings.on, open]);
  const save = (next: RouterSettings) => {
    setSettings(next);
    setFailed(false);
    rpc.call("router_set", next).catch(() => {
      setFailed(true);
      load();
    });
  };
  const set = (key: string, choice: Choice) => save({ ...settings, models: { ...settings.models, [key]: choice } });
  const ready = Array.isArray(catalog) ? catalog : [];
  const allowed = ready.flatMap((p) => p.models.filter((m) => choiceOf(settings, p.id, m.id).on).map((m) => modelName(m.id)));

  return (
    <section aria-label={tr("Модели для агентов")} className="ws-glass rounded-xl p-1.5">
      <div className="flex items-start gap-3 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold leading-5 text-foreground">{tr("Модели для агентов")}</h3>
          <p className="mt-0.5 text-pretty text-xs leading-4 text-foreground/80">
            {!settings.on
              ? tr("Выключено: агенты запускаются на модели, которую в проекте брали последней.")
              : catalog === "loading"
                ? tr("Главный чат сам выбирает модель под задачу. Загружаю список…")
                : catalog === "failed"
                  ? tr("Не удалось загрузить список моделей.")
                  : allowed.length > 0 ? tr("Главный чат сам подбирает модель под задачу и называет агента по роли. Можно брать: {0}.", allowed.length) : tr("Главному чату пока не из чего выбирать, отметьте модели.")}
          </p>
          {failed ? <p role="alert" className="mt-1 text-xs text-destructive">{tr("Не сохранилось, попробуйте ещё раз")}</p> : null}
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs text-foreground">
          <input type="checkbox" checked={settings.on} onChange={(e) => save({ ...settings, on: e.target.checked })} className="size-4 accent-foreground" />{tr("Включено")}</label>
      </div>
      {settings.on ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => (catalog === "failed" ? list() : setOpen(!open))}
          className={cx("flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-[13px] font-medium text-foreground hover:bg-foreground/5", focus)}
        >
          {catalog === "failed" ? tr("Загрузить ещё раз") : tr("Выбрать модели и для чего они")}
          <Icon name="ChevronDown" className={cx("ml-auto size-3.5 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      ) : null}
      {settings.on && open && used ? <p className="px-3 pb-1 text-right text-xs text-foreground/80">{tr("Справа: сколько агентов работало на модели за 7 дней")}</p> : null}
      {settings.on && open ? ready.map((p) => <Provider key={p.id} provider={p} settings={settings} set={set} used={used} />) : null}
    </section>
  );
}

function Provider({ provider, settings, set, used }: { provider: CatalogProvider; settings: RouterSettings; set: (key: string, choice: Choice) => void; used?: Record<string, number> }) {
  const [all, setAll] = useState(false);
  const { providers } = useProviders();
  const known = (m: CatalogModel) => {
    const key = keyOf(provider.id, m.id);
    return key in defaults() || key in settings.models;
  };
  const first = provider.models.filter(known);
  const rest = provider.models.filter((m) => !known(m));
  return (
    <div className="mt-1 border-t border-foreground/10 px-3 pb-2 pt-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ProviderIcon providerKind="agent" provider={providers.find((p) => p.id === provider.id) ?? { id: provider.id }} fallback="Bot" className="size-4 shrink-0" />
        <h4 className="text-sm font-semibold text-foreground">{provider.name}</h4>
        <span className="ml-auto text-xs text-foreground/80">
          {provider.limits.length === 0
            ? tr("Лимит неизвестен")
            : provider.limits.map((l, i) => (
                <span key={i} className={cx(l.used >= 75 && "font-medium text-amber-800 dark:text-amber-300")}>
                  {i > 0 ? "; " : ""}
                  {l.model ? tr("{0}: занято {1}%", modelName(l.model), Math.round(l.used)) : tr("Лимит: занято {0}%", Math.round(l.used))}
                  {l.used >= 75 && l.resetsAt ? tr(", обновится {0}", new Date(l.resetsAt).toLocaleDateString(locale(), { day: "numeric", month: "long" })) : ""}
                </span>
              ))}
        </span>
      </div>
      <ul className="mt-1.5">
        {[...first, ...(all ? rest : [])].map((m) => (
          <ModelRow key={m.id} model={m} choice={choiceOf(settings, provider.id, m.id)} set={(choice) => set(keyOf(provider.id, m.id), choice)} used={used && (used[keyOf(provider.id, m.id)] ?? 0)} />
        ))}
      </ul>
      {rest.length > 0 ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cx("mt-1 cursor-pointer rounded text-xs font-medium text-foreground underline underline-offset-2", focus)}>
          {all ? tr("Скрыть остальные") : tr("Показать остальные: {0}", rest.length)}
        </button>
      ) : null}
    </div>
  );
}

function ModelRow({ model, choice, set, used }: { model: CatalogModel; choice: { on: boolean; use: string }; set: (choice: Choice) => void; used?: number }) {
  const [use, setUse] = useState(choice.use);
  useEffect(() => {
    setUse(choice.use);
  }, [choice.use]);
  const name = modelName(model.id);
  const keep = () => {
    if (use.trim() !== choice.use) set({ on: choice.on, use: use.trim() });
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
      <label title={model.id} className="flex w-44 min-w-0 cursor-pointer items-center gap-2 text-[13px] text-foreground">
        <input type="checkbox" checked={choice.on} onChange={(e) => set({ on: e.target.checked, use: use.trim() })} className="size-4 shrink-0 accent-foreground" />
        <span className="truncate">{name}</span>
      </label>
      <input
        value={use}
        maxLength={300}
        disabled={!choice.on}
        onChange={(e) => setUse(e.target.value)}
        onBlur={keep}
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()}
        placeholder={choice.on ? tr("Для чего её брать") : tr("Не используется")}
        aria-label={tr("Для чего {0}", name)}
        className={cx("h-8 min-w-48 flex-1 rounded-lg border border-foreground/15 bg-background px-2.5 text-[13px] text-foreground placeholder:text-foreground/75 disabled:border-transparent disabled:bg-transparent", focus)}
      />
      {used === undefined ? null : (
        <span title={tr("Агентов за 7 дней: {0}", used)} className={cx("w-7 shrink-0 text-right text-[13px] tabular-nums", used > 0 ? "font-semibold text-foreground" : "text-foreground/75")}>{used}</span>
      )}
    </li>
  );
}
