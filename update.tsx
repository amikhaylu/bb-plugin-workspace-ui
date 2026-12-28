/** A new version of the plugin: bb looks for it, the plugin says so where it is
 * seen, installs it on a click and tells once what it brought. */
import { useCallback, useEffect, useRef, useState } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRealtime, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import { OnlyAnswer } from "./folding";
import { locale, tr } from "./lang";
import { NEWS } from "./news";
import { isNumber } from "./release";
import type { Fresh, rpcContract } from "./server";
import { Comet } from "./sky";
import { Card, REPO, Words, dark, main, plain, useOpen } from "./star";
import { makeSign } from "./store";
import { cx } from "./ui";

const ID = "workspace-ui";
const HOUR = 3_600_000;
const [useInSettings, useSettingsSay] = makeSign();
export { useSettingsSay };

export function useUpdate() {
  const rpc = useRpc<typeof rpcContract>();
  const sdk = useSdk();
  const [state, setState] = useState<Fresh>({ version: NEWS.version, to: null, news: false, needs: null, fixed: null, lost: false, at: null });
  const [ready, setReady] = useState(false);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const take = useCallback((next: Fresh) => {
    if (!alive.current) return;
    setReady(true);
    setState((now) => ((Object.keys(next) as (keyof Fresh)[]).every((key) => now[key] === next[key]) ? now : next));
  }, []);
  const load = useCallback(() => {
    rpc.call("update_get", null).then(take, () => undefined);
  }, [rpc, take]);
  const look = useCallback(() => {
    setLooking(true);
    rpc.call("update_look", null).then(take, () => { if (alive.current) setState((now) => ({ ...now, lost: true })); }).finally(() => { if (alive.current) setLooking(false); });
  }, [rpc, take]);
  useEffect(() => {
    alive.current = true;
    load();
    // bb is left open for days, looks for updates by itself and does not tell
    // the plugin: ask it every minute and when the window is back.
    const back = () => { if (document.visibilityState === "visible") load(); };
    const timer = setInterval(back, 60_000);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      alive.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [load]);
  useRealtime("update", load);

  const seen = useCallback(() => {
    setState((now) => ({ ...now, news: false }));
    rpc.call("news_seen", null).catch(() => undefined);
  }, [rpc]);
  /** bb does it in the background and then loads the new plugin in place of
   * this one, so what follows may never be reached. */
  const run = async () => {
    if (!state.to) return;
    setBusy(true);
    setFailed(false);
    try {
      let job = await sdk.plugins.experimental_startUpdate({ pluginId: ID });
      while (alive.current && (job.state === "queued" || job.state === "running")) {
        await new Promise((done) => setTimeout(done, 1000));
        job = await sdk.plugins.experimental_updateJobs.get({ jobId: job.id });
      }
      if (job.state === "failed" || (job.state === "completed" && job.result.outcome === "rolled-back")) throw new Error("not updated");
      if (alive.current) load();
    } catch {
      if (alive.current) setFailed(true);
    }
    if (alive.current) setBusy(false);
  };
  return { ...state, ready, looking, busy, failed, run, look, seen };
}
type Update = ReturnType<typeof useUpdate>;
/** Without the number if it is not known: a hash says nothing. */
const isOut = (to: string) => (isNumber(to) ? tr("Вышла версия {0}", to) : tr("Вышла новая версия"));

export function UpdateButton({ update: { busy, failed, run }, className }: { update: Update; className: string }) {
  return (
    <button type="button" disabled={busy} onClick={() => void run()} className={cx(className, "whitespace-nowrap disabled:cursor-default disabled:opacity-70")}>
      {busy ? <Icon name="LoaderCircle" className="size-4 animate-spin motion-reduce:animate-none" /> : null}
      {busy ? tr("Обновляю") : failed ? tr("Попробовать ещё раз") : tr("Обновить")}
    </button>
  );
}

export function UpdateCard({ update, close }: { update: Update; close: () => void }) {
  const open = useOpen();
  const navigate = useBbNavigate();
  const { to, version, failed } = update;
  return (
    <Card label={tr("Обновление Workspace UI")} sky={<Comet className="h-28 w-full" />} close={close}>
      <Words title={failed ? tr("Обновить не получилось") : isOut(to ?? "")}>
        {failed ? tr("Работает прежняя версия, ничего не пропало. Подробности на странице плагина.") : tr("У вас {0}. Проекты, чаты и настройки останутся как есть.", version)}
      </Words>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <UpdateButton update={update} className={cx(main, dark, "flex-1")} />
        <button type="button" onClick={() => (failed ? navigate.experimental_toPluginManagement(ID) : open(`${REPO}/releases`))} className={cx(plain, "flex-1 whitespace-nowrap")}>{failed ? tr("Страница плагина") : tr("Что нового")}</button>
      </div>
    </Card>
  );
}

/** The first thing in the plugin's settings: which version is at work, whether
 * there is a newer one, and the button that installs it. */
export function Version({ update }: { update: Update }) {
  const open = useOpen();
  const navigate = useBbNavigate();
  const { version, to, needs, fixed, lost, at, ready, looking, look, failed } = update;
  useInSettings();
  // Whoever opens the settings wants to know how it is now.
  const stale = ready && !fixed && !to && (at === null || Date.now() - at > HOUR / 12);
  const asked = useRef(false);
  useEffect(() => {
    if (!stale || asked.current) return;
    asked.current = true;
    look();
  }, [stale, look]);
  const what = <button type="button" onClick={() => open(`${REPO}/releases`)} className={cx(plain, "whitespace-nowrap")}>{tr("Что нового")}</button>;
  if (to)
    return (
      <section aria-label={tr("Обновление Workspace UI")} className="ws-glass overflow-hidden rounded-2xl @min-[620px]:flex">
        <Comet className="h-28 w-full shrink-0 @min-[620px]:h-auto @min-[620px]:min-h-36 @min-[620px]:w-72" />
        <div className="min-w-0 flex-1 self-center p-4 @min-[620px]:p-5">
          <h3 className="text-base font-semibold leading-snug text-foreground">{failed ? tr("Обновить не получилось") : isOut(to)}</h3>
          <p className="mt-1 max-w-prose text-pretty text-[13px] leading-[1.45] text-foreground/80">{failed ? tr("Работает прежняя версия, ничего не пропало. Подробности на странице плагина.") : tr("У вас {0}. Проекты, чаты и настройки останутся как есть.", version)}</p>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <UpdateButton update={update} className={cx(main, dark)} />
            {failed ? <button type="button" onClick={() => navigate.experimental_toPluginManagement(ID)} className={cx(plain, "whitespace-nowrap")}>{tr("Страница плагина")}</button> : what}
          </div>
        </div>
      </section>
    );
  const words = looking
    ? tr("Проверяю, есть ли новая версия")
    : needs
      ? isNumber(needs) ? tr("Вышла версия {0}, но для неё сначала обновите сам bb", needs) : tr("Вышла новая версия, но для неё сначала обновите сам bb")
      : fixed
        ? fixed === "folder" ? tr("Установлен из папки на этом компьютере, поэтому сам не обновляется") : tr("Установлена именно эта версия, новые не предлагаются")
        : lost
          ? tr("Проверить обновления не получилось. Есть ли интернет?")
          : at
            ? tr("Это последняя версия, проверено в {0}", new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }))
            : tr("Новая версия появится здесь сама");
  return (
    <section aria-label={tr("Версия плагина")} className="ws-glass flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl p-4">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="text-[15px] font-semibold leading-5 text-foreground">Workspace UI <span className="tabular-nums">{version}</span></h3>
        <p role="status" className="mt-0.5 text-pretty text-xs leading-[1.45] text-foreground/80">{words}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {fixed ? null : (
          <button type="button" disabled={looking} onClick={look} className={cx(plain, "whitespace-nowrap disabled:cursor-default disabled:opacity-70")}>
            {looking ? <Icon name="LoaderCircle" className="size-4 animate-spin motion-reduce:animate-none" /> : null}
            {tr("Проверить обновления")}
          </button>
        )}
        {what}
      </div>
    </section>
  );
}

export function NewsCard({ close }: { close: () => void }) {
  const open = useOpen();
  return (
    <Card label={tr("Что нового")} sky={<Comet className="h-28 w-full" />} close={close}>
      <h2 className="text-balance text-base font-semibold leading-snug text-foreground">{tr("Workspace UI обновился до {0}", NEWS.version)}</h2>
      <ul className="mt-2.5 space-y-2">
        {NEWS.points.map(([icon, words]) => (
          <li key={icon} className="flex gap-2.5 text-[13px] leading-[1.45] text-foreground/85">
            <Icon name={icon} fallback="Info" className="mt-0.5 size-4 shrink-0 text-foreground" />
            <span className="text-pretty">{tr(words)}</span>
          </li>
        ))}
      </ul>
      {/* The first of the news works fully only with this on, and it is bb's own setting: the user decides. */}
      <div className="-mx-2 mt-2">
        <OnlyAnswer />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={close} className={cx(main, dark, "flex-1 whitespace-nowrap")}>{tr("Понятно")}</button>
        <button type="button" onClick={() => open(`${REPO}/releases/tag/v${NEWS.version}`)} className={cx(plain, "flex-1 whitespace-nowrap")}>{tr("Подробнее")}</button>
      </div>
    </Card>
  );
}
