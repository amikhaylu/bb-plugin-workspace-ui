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
import { foldedBefore, type Answer, type Line } from "./answers";

export const KEPT = "data-ws-kept";
const PANE = ":is([data-split-pane-id],main)";
const row = (id: string) => `[data-timeline-row-id="${CSS.escape(id)}"]`;
/** The line "Worked for" of a turn. */
const lineOf = (threadId: string, turnId: string) => row(`${threadId}:${turnId}:turn`);
/** bb draws the line a moment after it has told that the turn is over. */
const SOON = 400;
/** Pages of one turn, two hundred rows each. */
const PAGES = 5;

type Sdk = ReturnType<typeof useSdk>;
async function read(sdk: Sdk, threadId: string, turnId: string, id: string, seq: number): Promise<Answer[]> {
  const rows: Line[] = [];
  let beforeCursor: string | undefined;
  for (let n = 0; n < PAGES; n++) {
    const page = await sdk.threads.timelineTurnSummaryDetails({ threadId, turnId, sourceSeqStart: 1, sourceSeqEnd: Math.max(1, seq - 1), deferContent: true, ...(beforeCursor ? { beforeCursor } : {}) });
    rows.unshift(...(page.rows as readonly Line[]));
    if (!page.olderCursor) break;
    beforeCursor = page.olderCursor;
  }
  return foldedBefore(rows, id);
}

/** What stood before a message of a finished turn does not change any more. */
const known = new Map<string, Answer[]>();

export function Kept({ message }: ExperimentalMessageMetadataProps) {
  return message.role === "assistant" && message.turnId ? <Earlier threadId={message.threadId} turnId={message.turnId} id={message.id} seq={message.messageSeq} /> : null;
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
    const timer = setTimeout(look, SOON);
    return () => clearTimeout(timer);
  }, [items, folded, threadId, turnId]);

  useEffect(() => {
    if ((!folded && !coming) || known.has(id)) return;
    let here = true;
    read(sdk, threadId, turnId, id, seq).then(
      (found) => {
        if (folded) known.set(id, found);
        if (here) setAnswers(found);
      },
      // It stays where bb has put it.
      () => undefined,
    );
    return () => void (here = false);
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
