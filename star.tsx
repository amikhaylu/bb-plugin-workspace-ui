/** The plugin asks for a star once it has been of use, and can be told where to
 * write when something is wrong. */
import { useCallback, useEffect, useState } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import type { rpcContract } from "./server";
import { cx, focus } from "./ui";

export const REPO = "https://github.com/amikhaylu/bb-plugin-workspace-ui";

function useOpen() {
  const navigate = useBbNavigate();
  return useCallback((url: string) => { if (!navigate.openUrl(url)) window.open(url, "_blank", "noopener"); }, [navigate]);
}

const Star = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
  </svg>
);

/** Stands at the foot of the panel, over nothing one works with. */
export function StarCard() {
  const rpc = useRpc<typeof rpcContract>();
  const open = useOpen();
  const [due, setDue] = useState(false);
  const load = useCallback(() => {
    rpc.call("star_get", null).then((r) => setDue(r.due), () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("star", load);
  if (!due) return null;
  const answer = (what: "given" | "later" | "never") => {
    setDue(false);
    rpc.call("star_set", what).catch(() => undefined);
  };
  const small = cx("h-8 flex-1 cursor-pointer rounded-lg text-xs text-foreground/80 hover:bg-foreground/5 hover:text-foreground", focus);
  return (
    <section aria-label={tr("Нравится интерфейс?")} className="ws-glass ws-solid ws-pop sticky bottom-0 z-10 mt-4 rounded-xl p-3.5 pb-2">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#f5b301] text-[#3d2c00]"><Star className="size-5" /></span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold leading-5 text-foreground">{tr("Нравится интерфейс?")}</h2>
          <p className="mt-0.5 text-xs leading-[1.45] text-foreground/80">{tr("Звезда на GitHub поможет другим найти Workspace UI.")}</p>
        </div>
      </div>
      <button type="button" onClick={() => { open(REPO); answer("given"); }} className={cx("ws-press mt-3 h-8 w-full cursor-pointer rounded-lg bg-foreground text-xs font-medium text-background hover:opacity-85", focus)}>{tr("Поставить звезду на GitHub")}</button>
      <div className="mt-1 flex gap-1">
        <button type="button" title={tr("Напомнить через неделю")} onClick={() => answer("later")} className={small}>{tr("Позже")}</button>
        <button type="button" onClick={() => answer("never")} className={small}>{tr("Не показывать")}</button>
      </div>
    </section>
  );
}

/** The same for good, at the end of the settings. */
export function About() {
  const open = useOpen();
  const link = cx("ws-press flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-foreground/15 px-3 text-xs text-foreground hover:bg-foreground/5", focus);
  return (
    <section aria-label="Workspace UI" className="ws-glass flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl p-4">
      <div className="min-w-52 flex-1">
        <h3 className="text-[15px] font-semibold leading-5 text-foreground">Workspace UI</h3>
        <p className="mt-0.5 text-xs leading-[1.45] text-foreground/80">{tr("Бесплатный плагин с открытым кодом. Напишите, чего не хватает или что сломалось.")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => open(REPO)} className={link}><Star className="size-3.5 text-[#d99a00]" />{tr("Поставить звезду")}</button>
        <button type="button" onClick={() => open(`${REPO}/issues/new`)} className={link}><Icon name="MessageSquare" className="size-3.5" />{tr("Написать автору")}</button>
        <button type="button" onClick={() => open(`${REPO}/releases`)} className={link}><Icon name="Info" className="size-3.5" />{tr("Что нового")}</button>
      </div>
    </section>
  );
}
