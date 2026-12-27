/** The lower right corner of the window: one card at a time. The star and the
 * news wait for a page where nobody is in the middle of something: the start
 * page or the results. A new version comes anywhere, over a chat above its
 * composer (glass.ts), so that nothing one needs is covered. */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLang } from "./follow";
import { tr } from "./lang";
import { Spark, type Lamp } from "./sky";
import { StarCard, useStar } from "./star";
import { useStored } from "./store";
import { cx, focus } from "./ui";
import { NewsCard, UpdateCard, useUpdate } from "./update";

let calm = 0;
const heard = new Set<() => void>();
const tell = () => { for (const one of [...heard]) one(); };
const hear = (one: () => void) => {
  heard.add(one);
  return () => void heard.delete(one);
};
/** Said by a page where any card may come by itself. */
export function useCalmPage() {
  useEffect(() => {
    calm++;
    tell();
    return () => {
      calm--;
      tell();
    };
  }, []);
}

/** Lives in the side panel, which is there on every page. The wait is long
 * enough to see the page first. */
export function Corner({ lamps, wait = 900 }: { lamps: readonly Lamp[]; wait?: number }) {
  const here = useSyncExternalStore(hear, () => calm > 0);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    setSeen(false);
    const timer = setTimeout(() => setSeen(true), wait);
    return () => clearTimeout(timer);
  }, [here, wait]);
  const ready = here && seen;
  const update = useUpdate();
  const star = useStar();
  // "Later" is said to one version: the next one speaks up again.
  const [later, setLater] = useStored<string | null>("update-later", null);
  const [asked, setAsked] = useState(false);

  const to = update.to;
  const news = update.news && ready;
  const offered = to !== null && !news && (asked || update.busy || (seen && later !== to));
  const card = news ? (
    <NewsCard close={update.seen} />
  ) : offered ? (
    <UpdateCard update={update} close={() => { setAsked(false); setLater(to); }} />
  ) : ready && !to && star.shown ? (
    <StarCard star={star} lamps={lamps} />
  ) : null;
  return (
    <>
      {to && !offered ? (
        <button type="button" onClick={() => setAsked(true)} className={cx("ws-sky ws-call ws-press sticky bottom-1 z-10 mb-1 mt-4 flex h-11 w-full cursor-pointer items-center gap-2 rounded-xl pl-2.5 pr-2 text-left text-[13px] font-semibold text-white", focus)}>
          <Spark className="size-6 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{tr("Обновить Workspace UI")}</span>
          <span className="shrink-0 rounded-md bg-[#ffd257] px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#2c2000]">{to}</span>
        </button>
      ) : null}
      {card ? <Place>{card}</Place> : null}
    </>
  );
}

/** Inside bb's sheet, so the card stays off the side panel. */
function Place({ children }: { children: ReactNode }) {
  const lang = useLang();
  return createPortal(
    <div data-bb-plugin="workspace-ui" translate={lang === "en" ? "no" : undefined}>
      <div className="ws-spot absolute bottom-4 right-4 z-30 w-[min(340px,calc(100%-2rem))]">{children}</div>
    </div>,
    document.querySelector('main[data-sidebar="inset"]') ?? document.body,
  );
}
