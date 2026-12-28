/** Puts an answer that bb has folded away back above the words that came after
 * it. While bb draws the answer itself, this one is not shown. */
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import {
  experimental_useConversationOutline as useOutline,
  experimental_useThread as useThread,
  Markdown,
  useSdk,
  type ExperimentalMessageMetadataProps,
} from "@get-bb/plugin-sdk/app";
import { foldedBefore, isTyped, type Answer, type Line } from "./answers";

export const KEPT = "data-ws-kept";
const PANE = ":is([data-split-pane-id],main)";
const ROW = "data-timeline-row-id";
const row = (id: string) => `[${ROW}="${CSS.escape(id)}"]`;
/** The line "Worked for" of a turn. What it has folded, bb draws inside it. A
 * turn that somebody has written into has several, and they bear numbers. */
const lineId = (threadId: string, turnId: string) => `${threadId}:${turnId}:turn`;
const lineOf = (id: string) => `[${ROW}^="${CSS.escape(id)}"]`;
/** Pages of one turn, two hundred rows each: a turn of a whole day has thirty. */
const PAGES = 60;
/** A request that did not get through is made again this many times. */
const TRIES = 6;

type Sdk = ReturnType<typeof useSdk>;
async function read(sdk: Sdk, threadId: string, turnId: string, id: string, seq: number): Promise<Answer[]> {
  const rows: Line[] = [];
  let beforeCursor: string | undefined;
  for (let n = 0; n < PAGES; n++) {
    const page = await sdk.threads.timelineTurnSummaryDetails({ threadId, turnId, sourceSeqStart: 1, sourceSeqEnd: Math.max(1, seq - 1), deferContent: true, ...(beforeCursor ? { beforeCursor } : {}) });
    rows.unshift(...(page.rows as readonly Line[]));
    // What stood before the user's own message does not matter here.
    if (!page.olderCursor || page.rows.some((row) => isTyped(row as Line))) break;
    beforeCursor = page.olderCursor;
  }
  return foldedBefore(rows, id);
}

function makeStore<T>() {
  const all = new Map<string, T>();
  const heard = new Set<() => void>();
  const hear = (tell: () => void) => {
    heard.add(tell);
    return () => void heard.delete(tell);
  };
  const tell = () => {
    for (const one of [...heard]) one();
  };
  return { all, hear, tell };
}
/** What stood before a message of a finished turn does not change any more. */
const known = makeStore<Answer[]>();
/** Answer → the messages that have it above them, with their numbers. */
const claims = makeStore<Map<string, number>>();
/** An answer stands once: above the first of the messages that ask for it. */
const isFirst = (answer: string, id: string) => {
  const own = claims.all.get(answer);
  return !own?.has(id) || [...own].every(([other, seq]) => other === id || seq > own.get(id)! || (seq === own.get(id) && other > id));
};

/** bb draws the line "Worked for" a moment after the turn is over, on a busy
 * computer much later, and may take it away again. One watch for all messages. */
const looks = new Set<(lines: ReadonlySet<string>) => void>();
const SOON = 200;
let watch: MutationObserver | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const linesNow = () => new Set(Array.from(document.querySelectorAll(`[${ROW}*=":turn"]`), (line) => line.getAttribute(ROW)!.replace(/:\d+$/, "")));
function lookAll() {
  timer = undefined;
  const lines = linesNow();
  for (const look of [...looks]) look(lines);
}
function onFold(look: (lines: ReadonlySet<string>) => void) {
  looks.add(look);
  look(linesNow());
  if (!watch) {
    watch = new MutationObserver(() => (timer ??= setTimeout(lookAll, SOON)));
    watch.observe(document.body, { childList: true, subtree: true });
  }
  return () => {
    looks.delete(look);
    if (looks.size > 0) return;
    watch?.disconnect();
    watch = undefined;
    clearTimeout(timer);
    timer = undefined;
  };
}
/** A turn seen from one of its messages: whole, folded away above it, or folded
 * together with it. Unknown while the line may be further up than bb has loaded. */
type Fold = "whole" | "folded" | "inside";
function foldOf(line: string, id: string, lines: ReadonlySet<string>): Fold | undefined {
  const own = document.querySelector(row(id));
  // Opened, the line shows its messages itself, each in its place.
  if (own?.parentElement?.closest(lineOf(line))) return "inside";
  if (lines.has(line)) return "folded";
  return own && document.querySelector(`[${ROW}]`) !== own ? "whole" : undefined;
}

export function Kept({ message }: ExperimentalMessageMetadataProps) {
  return message.role === "assistant" && message.turnId ? <Earlier key={message.id} threadId={message.threadId} turnId={message.turnId} id={message.id} seq={message.messageSeq} /> : null;
}

const NONE: Answer[] = [];
function Earlier({ threadId, turnId, id, seq }: { threadId: string; turnId: string; id: string; seq: number }) {
  const sdk = useSdk();
  const { thread } = useThread(threadId);
  // It changes with every message, and also when bb folds a turn.
  const { items } = useOutline(threadId, "assistant");
  const [fold, setFold] = useState<Fold>("whole");
  const folded = fold === "folded";
  const [early, setEarly] = useState<Answer[]>(NONE);
  const answers = useSyncExternalStore(known.hear, () => known.all.get(id)) ?? early;
  const at = items.findIndex((m) => m.id === id);
  // While the turn goes on, its earlier words are still there: asked for in
  // time, they take their place at the very moment bb folds them.
  const coming = !folded && at > 0 && items[at - 1]!.id.includes(`|turn:${turnId}|`) && at === items.length - 1;

  const line = lineId(threadId, turnId);
  useEffect(() => onFold((lines) => setFold((was) => foldOf(line, id, lines) ?? was)), [line, id]);

  useEffect(() => {
    if ((!folded && !coming) || known.all.has(id)) return;
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (tries: number) =>
      void read(sdk, threadId, turnId, id, seq).then(
        (found) => {
          if (here) setEarly(found);
          if (!folded) return;
          known.all.set(id, found);
          known.tell();
        },
        () => here && tries < TRIES && (timer = setTimeout(() => go(tries + 1), 1000 * 2 ** tries)),
      );
    go(0);
    return () => {
      here = false;
      clearTimeout(timer);
    };
    // The number of a message changes with every word: only the start and the end of it are waited for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sdk, threadId, turnId, id, folded, coming]);

  const ids = answers.map((m) => m.id).join("\n");
  useLayoutEffect(() => {
    if (!folded || !ids) return;
    for (const answer of ids.split("\n")) claims.all.set(answer, new Map(claims.all.get(answer)).set(id, seq));
    claims.tell();
    return () => {
      for (const answer of ids.split("\n")) claims.all.get(answer)?.delete(id);
      claims.tell();
    };
  }, [ids, id, seq, folded]);
  // Which of them another message shows already.
  const taken = useSyncExternalStore(claims.hear, () => ids.split("\n").filter((answer) => !isFirst(answer, id)).join("\n"));
  const mine = answers.filter((m) => !taken.split("\n").includes(m.id));

  if (mine.length === 0 || fold === "inside") return null;
  const when = folded ? "" : `:has(${lineOf(line)})`;
  return (
    <div>
      {/* Never beside the very same message, and not before bb has hidden it. */}
      <style>{mine.map((m) => `${PANE}${when}:not(:has(${row(m.id)})) [${KEPT}="${CSS.escape(m.id)}"]{display:block!important}`).join("\n")}</style>
      {mine.map((m) => (
        <div key={m.id} style={{ display: "none", marginBottom: 14 }} {...{ [KEPT]: m.id }}>
          <Markdown content={m.text} experimental_message={{ id: m.id, threadId, turnId, projectId: thread?.projectId ?? null }} />
        </div>
      ))}
    </div>
  );
}
