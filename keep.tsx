/** What a chat has said stays in sight until it is read. bb follows the end of
 * a conversation, so an agent that finishes pushes the chat's words up and out
 * of the window, also while they are being written. Here they stay where they
 * are, and what comes later waits underneath. */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  experimental_Icon as Icon,
  experimental_useConversationOutline as useOutline,
  experimental_useTimelineViewport as useViewport,
  type ExperimentalThreadRailProps,
} from "@get-bb/plugin-sdk/app";
import { useLang } from "./follow";
import { tr } from "./lang";
import { KEPT } from "./kept";
import { cssText, plain } from "./plain";
import { useStored } from "./store";
import { cx, focus } from "./ui";
import { isNote, isReport, isSeen, isTall, leftOut, NOTHING, pushed, Reader, spare, type Left, type Said, type Spot } from "./unread";

const LOOK = 250;
/** How far over the edge the words may slip before they are held: less and bb
 * still takes the place for the end of the chat. */
const SLIP = 12;
/** Room for the button about new messages, so that it covers no words. */
const NOTE = 56;
/** Air above a message the chat is led to. */
const AIR = 16;
/** How long after a wheel, a finger or a key the chat belongs to the user. */
const HANDS = 1_000;
/** On the way to a message further off: how long bb has to draw what comes in
 * sight, how many looks at the same place mean the end, and how many at all. */
const DRAW = 40;
const STUCK = 10;
const STEPS = 400;

const left = new Map<string, Left>();
const readers = new Map<string, Reader>();
const heard = new Set<() => void>();
const hear = (tell: () => void) => {
  heard.add(tell);
  return () => void heard.delete(tell);
};
function put(threadId: string, next: Left) {
  const now = left.get(threadId) ?? NOTHING;
  const same = (a: Left["above"], b: Left["above"]) => a.length === b.length && a.every((m, i) => m.id === b[i]!.id && m.messageSeq === b[i]!.messageSeq);
  if (same(now.above, next.above) && same(now.below, next.below)) return;
  left.set(threadId, next);
  for (const tell of [...heard]) tell();
}

/** A message as bb draws it, or as kept.tsx does once bb has folded it. */
const rowOf = (pane: ParentNode, id: string) => pane.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(id)}"]`) ?? pane.querySelector<HTMLElement>(`[${KEPT}="${CSS.escape(id)}"]`);

/** Answers put back above a message stand in its row, and are not its words. */
const olderIn = (row: HTMLElement) => Array.from(row.querySelectorAll<HTMLElement>(`[${KEPT}]`));
const lettersOf = (row: HTMLElement | null) => row && (row.textContent?.length ?? 0) - olderIn(row).reduce((sum, el) => sum + (el.textContent?.length ?? 0), 0);

interface Place extends Spot {
  box: HTMLElement;
  row: HTMLElement;
}
function placeOf(pane: ParentNode, id: string): Place | null {
  const row = rowOf(pane, id);
  const box = row?.closest<HTMLElement>("[data-page-scroll-viewport]");
  if (!row || !box) return null;
  const edge = box.getBoundingClientRect();
  const foot = box.querySelector("[data-scroll-footer]")?.getBoundingClientRect().top ?? edge.bottom;
  const { top: above, bottom } = row.getBoundingClientRect();
  // Put back by kept.tsx, but not shown.
  if (bottom <= above) return null;
  const top = Math.max(above, ...olderIn(row).map((el) => el.getBoundingClientRect()).flatMap((r) => (r.height > 0 ? r.bottom : [])));
  return { box, row, top: top - edge.top, bottom: bottom - edge.top, room: foot - edge.top - NOTE };
}

let ours = false;
/** Moves the chat as a turn of the wheel does. Moved in any other way, bb puts
 * it back to the end at once. */
function move(box: HTMLElement, by: number) {
  ours = true;
  box.dispatchEvent(new WheelEvent("wheel", { deltaY: by }));
  ours = false;
  box.scrollTop += by;
}

let trip = 0;
/** Leads to the first of the messages that is drawn, going on until one is: bb
 * draws only what is near. Its own links are of no use here, it answers "not
 * found" to a message that it has folded. */
async function lead(pane: ParentNode, threadId: string, list: readonly Said[], way: 1 | -1) {
  const own = ++trip;
  const nap = () => new Promise((done) => setTimeout(done, DRAW));
  const there = () => list.map((m) => placeOf(pane, m.id)).find((at) => at !== null);
  const box = pane.querySelector<HTMLElement>("[data-page-scroll-viewport]");
  const from = box?.scrollTop ?? 0;
  let at = there();
  for (let step = 0, stuck = 0; box && !at && step < STEPS && stuck < STUCK; step++) {
    const was = box.scrollTop;
    move(box, way * box.clientHeight);
    await nap();
    if (own !== trip) return;
    stuck = Math.abs(box.scrollTop - was) < 1 ? stuck + 1 : 0;
    at = there();
  }
  if (!at) {
    // Below, the end of the chat is the right place anyway.
    if (box && way < 0) move(box, from - box.scrollTop);
    return readers.get(threadId)?.forget(list);
  }
  move(at.box, at.top - AIR);
  // What is drawn on the way takes more or less room than bb has thought.
  await nap();
  const now = own === trip && there();
  if (now && Math.abs(now.top - AIR) > 1) move(now.box, now.top - AIR);
}

const paneOf = (from: Element | null): ParentNode => from?.closest("[data-split-pane-id]") ?? document.querySelector("main") ?? document;

/** Draws nothing: it stands beside the conversation and watches it. */
export function KeepUnread({ threadId }: ExperimentalThreadRailProps) {
  const [on] = useStored("keep-unread", true);
  return (
    <>
      <Glimpses threadId={threadId} />
      {on ? <Watch key={threadId} threadId={threadId} /> : null}
    </>
  );
}

/** What an agent reports, without the line that says it has finished. */
export const reportOf = (preview: string) => plain(preview.replace(/^\[bb system\]\s*@thread:\S+\s+[^:]{1,40}:\s*/, ""));

/** Under "the agent has finished" bb shows the same words once more. The start
 * of the report stands there instead; opened, the line is bb's own. */
function Glimpses({ threadId }: { threadId: string }) {
  const { items } = useOutline(threadId, "user");
  const rules = useMemo(
    () =>
      items.flatMap((m) => {
        const words = m.preview.startsWith("[bb system] @thread:") ? reportOf(m.preview) : "";
        if (!words) return [];
        const line = `main [data-timeline-row-id="${CSS.escape(m.id)}"] .truncate`;
        return `${line} > [data-markdown-preview],${line}:has(> [data-markdown-preview]) + *{display:none}${line}:has(> [data-markdown-preview])::before{content:"${cssText(words)}"}`;
      }),
    [items],
  );
  return rules.length > 0 ? <style>{rules.join("\n")}</style> : null;
}

interface Hold {
  id: string;
  /** How much of the message was lost already when the report came. */
  lost: number;
  /** bb no longer follows the end: the message is held. */
  held: boolean;
  tries: number;
}

function Watch({ threadId }: { threadId: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const said = useOutline(threadId, "assistant");
  const asked = useOutline(threadId, "user");
  const view = useViewport();
  const reader = useRef(new Reader());
  const known = useRef<{ asked: string | undefined; follows: boolean; hold: Hold | null } | null>(null);
  const ready = said.status === "ready" && asked.status === "ready" && view !== null;

  const now = useRef({ said: said.items, asked: asked.items, view });
  now.current = { said: said.items, asked: asked.items, view };

  useEffect(() => {
    if (!ready) return;
    let hands = -Infinity;
    readers.set(threadId, reader.current);
    /** How the messages stood a look ago: the report itself moves them too. */
    let stood = new Map<string, number>();
    const paneNow = () => paneOf(place.current);

    const keep = () => {
      const was = known.current;
      const hold = was?.hold;
      const at = hold && placeOf(paneNow(), hold.id);
      if (!was || !hold || !at) return;
      const off = spare(at) - hold.lost;
      if (Date.now() - hands < HANDS) {
        // The user has moved the chat away from it.
        if (off < -SLIP) was.hold = null;
      } else if (off < -SLIP && !reader.current.isRead(hold.id)) {
        hold.held = true;
        // Should bb ever take the chat back each time, the button is left.
        if (++hold.tries > 4) was.hold = null;
        else move(at.box, off);
      } else if (hold.held && off > SLIP && isTall(at)) {
        // Taller than the window and still being written: its end stays in sight.
        move(at.box, off);
      }
    };

    const look = () => {
      const { said, asked, view } = now.current;
      if (!view) return;
      const pane = paneNow();
      const present = document.visibilityState === "visible";
      // bb tells what is in sight once the chat stands still, and a message that
      // is being written does not let it stand: the last ones are looked up.
      const inSight = new Set(
        [...new Set([...view.visibleMessageIds, ...said.slice(-3).map((m) => m.id), ...asked.slice(-2).map((m) => m.id)])].filter((id) => {
          const at = placeOf(pane, id);
          return at ? isSeen(at) : view.visibleMessageIds.includes(id);
        }),
      );
      reader.current.look(said, inSight, Date.now(), present, (id) => lettersOf(rowOf(pane, id)) ?? undefined);

      const last = asked.at(-1);
      const was = (known.current ??= { asked: last?.id, follows: view.atLatest, hold: null });
      const byHand = Date.now() - hands < 4 * HANDS;
      if (view.atLatest) {
        if (!was.follows && byHand) {
          reader.current.readAll(said);
          was.hold = null;
        }
        was.follows = true;
      } else if (byHand || was.hold?.held) was.follows = false;

      if (last && last.id !== was.asked) {
        was.asked = last.id;
        if (!isReport(last)) {
          reader.current.readAll(said);
          was.hold = null;
          was.follows = true;
        } else if (present && was.follows && !(was.hold?.held && !reader.current.isRead(was.hold.id))) {
          // The first words not read yet, or the last ones: they may still grow.
          // The report may have pushed them out within this very look.
          const seen = said.filter((m) => inSight.has(m.id) || stood.has(m.id));
          const mine = seen.find((m) => !reader.current.isRead(m.id)) ?? seen.at(-1);
          if (mine && was.hold?.id !== mine.id) was.hold = { id: mine.id, lost: Math.min(0, stood.get(mine.id) ?? 0), held: false, tries: 0 };
        }
      }
      const at = was.hold && placeOf(pane, was.hold.id);
      if (was.hold && at && spare(at) - was.hold.lost >= -SLIP) was.hold.tries = 0;
      keep();
      stood = new Map(
        said.filter((m) => inSight.has(m.id)).flatMap((m) => {
          const at = placeOf(pane, m.id);
          return at ? [[m.id, spare(at)] as const] : [];
        }),
      );
      const visible = [...said, ...asked].filter((m) => inSight.has(m.id));
      const topOf = (id: string) => placeOf(pane, id)?.top;
      const unread = reader.current.unread(said).filter((m) => topOf(m.id) !== undefined || !isNote(m, said, asked));
      put(threadId, leftOut(unread, visible, pushed(said, asked.filter(isReport)), view.atLatest, topOf));
    };

    const touch = (e: Event) => {
      if (ours || !(e.target instanceof Element) || !paneNow().contains(e.target)) return;
      if (e.type !== "wheel" && e.target.closest("textarea,input,[contenteditable]")) return;
      hands = Date.now();
      trip++;
      if (known.current?.hold?.held) known.current.hold = null;
    };
    const touches = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const kind of touches) document.addEventListener(kind, touch, { capture: true, passive: true });
    document.addEventListener("scroll", keep, { capture: true, passive: true });
    look();
    const timer = setInterval(look, LOOK);
    return () => {
      for (const kind of touches) document.removeEventListener(kind, touch, { capture: true });
      document.removeEventListener("scroll", keep, { capture: true });
      clearInterval(timer);
      readers.delete(threadId);
      put(threadId, NOTHING);
    };
  }, [ready, threadId]);

  return <span ref={place} hidden />;
}

/** Says where the unread words are and leads there. */
export function UnreadNote({ threadId }: { threadId: string }) {
  useLang();
  const { above, below } = useSyncExternalStore(hear, () => left.get(threadId) ?? NOTHING);
  const list = above.length > 0 ? above : below;
  const first = list[0];
  if (!first) return null;
  const up = above.length > 0;
  const words = up
    ? list.length > 1 ? tr("Не прочитано сообщений чата: {0}", list.length) : tr("Сообщение чата ушло вверх")
    : list.length > 1 ? tr("Ниже новых сообщений: {0}", list.length) : tr("Ниже новое сообщение");
  return (
    <button
      type="button"
      title={first.preview}
      onClick={(e) => void lead(paneOf(e.currentTarget), threadId, list, up ? -1 : 1)}
      className={cx("ws-unread absolute bottom-full left-1/2 z-30 mb-6 flex h-8 -translate-x-1/2 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium", focus)}
    >
      <Icon name={up ? "ArrowUp" : "ArrowDown"} className="size-3.5 shrink-0" />
      {words}
    </button>
  );
}
