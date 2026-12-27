/** What a chat has said stays in sight until it is read. bb follows the end of
 * a conversation, so an agent that finishes pushes the chat's words up and out
 * of the window. Here they stop at its upper edge, and what comes later waits
 * underneath. */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  experimental_Icon as Icon,
  experimental_useConversationOutline as useOutline,
  experimental_useTimelineViewport as useViewport,
  useBbNavigate,
  type ExperimentalThreadRailProps,
} from "@get-bb/plugin-sdk/app";
import { useLang } from "./follow";
import { tr } from "./lang";
import { plain } from "./plain";
import { useStored } from "./store";
import { cx, focus } from "./ui";
import { isReport, leftOut, NOTHING, Reader, type Left } from "./unread";

const LOOK = 250;
/** How far over the edge the words may slip before they are held: less and bb
 * still takes the place for the end of the chat. */
const SLIP = 12;

const left = new Map<string, Left>();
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

const rowOf = (pane: ParentNode, id: string) => pane.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(id)}"]`);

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
/** Any text as the inside of a CSS string. */
export const cssText = (text: string) => text.replace(/["\\<\n\r\f]/g, (c) => `\\${c.codePointAt(0)!.toString(16)} `);

function Watch({ threadId }: { threadId: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const said = useOutline(threadId, "assistant");
  const asked = useOutline(threadId, "user");
  const view = useViewport();
  const navigate = useBbNavigate();
  const reader = useRef(new Reader());
  const known = useRef<{ asked: string | undefined; end: boolean; hold: string | null } | null>(null);
  const ready = said.status === "ready" && asked.status === "ready" && view !== null;

  const now = useRef({ said: said.items, asked: asked.items, view, navigate });
  now.current = { said: said.items, asked: asked.items, view, navigate };

  useEffect(() => {
    if (!ready) return;
    const look = () => {
      const { said, asked, view, navigate } = now.current;
      if (!view) return;
      const pane = place.current?.closest("[data-split-pane-id]") ?? document.querySelector("main") ?? document;
      const present = document.visibilityState === "visible";
      const inSight = new Set(view.visibleMessageIds);
      reader.current.look(said, inSight, Date.now(), present, (id) => rowOf(pane, id)?.textContent?.length ?? 200);

      const last = asked.at(-1);
      const was = (known.current ??= { asked: last?.id, end: view.atLatest, hold: null });
      if (last && last.id !== was.asked) {
        was.asked = last.id;
        if (!isReport(last)) {
          reader.current.readAll(said);
          was.hold = null;
        } else if (present && was.end) was.hold = said.filter((m) => inSight.has(m.id) && !reader.current.isRead(m.id)).at(-1)?.id ?? was.hold;
      }
      if (view.atLatest && !was.end) {
        reader.current.readAll(said);
        was.hold = null;
      }
      was.end = view.atLatest;

      const held = was.hold === null ? undefined : said.find((m) => m.id === was.hold);
      if (held && reader.current.isRead(held.id)) was.hold = null;
      else if (held) {
        const row = rowOf(pane, held.id);
        const box = row?.closest("[data-page-scroll-viewport]");
        if (row && box && row.getBoundingClientRect().top < box.getBoundingClientRect().top - SLIP) {
          was.hold = null;
          was.end = false;
          navigate.toThread(threadId, { messageSeq: held.messageSeq });
        }
      }
      const visible = [...said, ...asked].filter((m) => inSight.has(m.id));
      put(threadId, leftOut(reader.current.unread(said), visible, asked.filter(isReport), view.atLatest));
    };
    look();
    const timer = setInterval(look, LOOK);
    return () => {
      clearInterval(timer);
      put(threadId, NOTHING);
    };
  }, [ready, threadId]);

  return <span ref={place} hidden />;
}

/** Says where the unread words are and leads there. */
export function UnreadNote({ threadId }: { threadId: string }) {
  useLang();
  const navigate = useBbNavigate();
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
      onClick={() => navigate.toThread(threadId, { messageSeq: first.messageSeq })}
      className={cx("ws-unread absolute bottom-full left-1/2 z-30 mb-6 flex h-8 -translate-x-1/2 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium", focus)}
    >
      <Icon name={up ? "ArrowUp" : "ArrowDown"} className="size-3.5 shrink-0" />
      {words}
    </button>
  );
}
