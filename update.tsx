/** A new version of the plugin: bb looks for it, the plugin says so where it is
 * seen, installs it on a click and tells once what it brought. */
import { useCallback, useEffect, useRef, useState } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRealtime, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import { NEWS } from "./news";
import type { rpcContract } from "./server";
import { Comet } from "./sky";
import { Card, REPO, Words, dark, main, plain, useOpen } from "./star";
import { cx } from "./ui";

const ID = "workspace-ui";

export function useUpdate() {
  const rpc = useRpc<typeof rpcContract>();
  const sdk = useSdk();
  const [state, setState] = useState<{ version: string; to: string | null; news: boolean }>({ version: NEWS.version, to: null, news: false });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const load = useCallback(() => {
    rpc.call("update_get", null).then(
      (next) => setState((now) => (now.version === next.version && now.to === next.to && now.news === next.news ? now : next)),
      () => undefined,
    );
  }, [rpc]);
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
  return { ...state, busy, failed, run, seen };
}
type Update = ReturnType<typeof useUpdate>;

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
      <Words title={failed ? tr("Обновить не получилось") : tr("Вышла версия {0}", to ?? "")}>
        {failed ? tr("Работает прежняя версия, ничего не пропало. Подробности на странице плагина.") : tr("У вас {0}. Проекты, чаты и настройки останутся как есть.", version)}
      </Words>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <UpdateButton update={update} className={cx(main, dark, "flex-1")} />
        <button type="button" onClick={() => (failed ? navigate.experimental_toPluginManagement(ID) : open(`${REPO}/releases`))} className={cx(plain, "flex-1 whitespace-nowrap")}>{failed ? tr("Страница плагина") : tr("Что нового")}</button>
      </div>
    </Card>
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
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={close} className={cx(main, dark, "flex-1 whitespace-nowrap")}>{tr("Понятно")}</button>
        <button type="button" onClick={() => open(`${REPO}/releases/tag/v${NEWS.version}`)} className={cx(plain, "flex-1 whitespace-nowrap")}>{tr("Подробнее")}</button>
      </div>
    </Card>
  );
}
