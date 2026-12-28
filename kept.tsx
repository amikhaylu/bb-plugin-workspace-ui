/** Puts an answer that bb has folded away back above the words that came after
 * it. While bb draws the answer itself, this one is not shown. */
import { useEffect, useState } from "react";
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
const row = (id: string) => `[data-timeline-row-id="${CSS.escape(id)}"]`;
/** The line "Worked for" of a turn. */
const lineOf = (threadId: string, turnId: string) => row(`${threadId}:${turnId}:turn`);
/** bb draws the line a moment after it has told that the turn is over, and on a
 * busy computer that moment is long. */
const SOON = [400, 1500, 5000, 15_000];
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

/** What stood before a message of a finished turn does not change any more. */
const known = new Map<string, Answer[]>();

export function Kept({ message }: ExperimentalMessageMetadataProps) {
  return message.role === "assistant" && message.turnId ? <Earlier key={message.id} threadId={message.threadId} turnId={message.turnId} id={message.id} seq={message.messageSeq} /> : null;
}

function Earlier({ threadId, turnId, id, seq }: { threadId: string; turnId: string; id: string; seq: number }) {
  const sdk = useSdk();
  const { thread } = useThread(threadId);
  // It changes with every message, and also when bb folds a turn.
  const { items } = useOutline(threadId, "assistant");
  const [folded, setFolded] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>(known.get(id) ?? []);
  const at = items.findIndex((m) => m.id === id);
  // While the turn goes on, its earlier words are still there: asked for in
  // time, they take their place at the very moment bb folds them.
  const coming = !folded && at > 0 && items[at - 1]!.id.includes(`|turn:${turnId}|`) && at === items.length - 1;

  useEffect(() => {
    if (folded) return;
    const look = () => document.querySelector(lineOf(threadId, turnId)) !== null && setFolded(true);
    look();
    const timers = SOON.map((wait) => setTimeout(look, wait));
    return () => timers.forEach(clearTimeout);
  }, [items, folded, threadId, turnId, thread?.status]);

  useEffect(() => {
    if ((!folded && !coming) || known.has(id)) return;
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (tries: number) =>
      void read(sdk, threadId, turnId, id, seq).then(
        (found) => {
          if (folded) known.set(id, found);
          if (here) setAnswers(found);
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

  if (answers.length === 0) return null;
  const line = folded ? "" : `:has(${lineOf(threadId, turnId)})`;
  return (
    <div className="ws-kept">
      {/* Never beside the very same message, and not before bb has hidden it. */}
      <style>{answers.map((m) => `${PANE}${line}:not(:has(${row(m.id)})) [${KEPT}="${CSS.escape(m.id)}"]{display:block!important}`).join("\n")}</style>
      {answers.map((m) => (
        <div key={m.id} style={{ display: "none" }} {...{ [KEPT]: m.id }}>
          <Markdown content={m.text} experimental_message={{ id: m.id, threadId, turnId, projectId: thread?.projectId ?? null }} />
        </div>
      ))}
    </div>
  );
}
