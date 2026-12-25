import { tr } from "./lang";
import { useEffect, useState } from "react";
import { useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";
import { cx, focus } from "./ui";

interface Hit {
  threadId: string;
  projectId: string;
  title: string;
  archived: boolean;
  seq: number;
  text: string;
  marks: { start: number; end: number }[];
}
const WAIT = 300;
const LEAST = 3;

/** Chats where the words were said, under the chats found by name. A click
 * opens the chat at that very message. */
export function FoundMessages({ query, projectId, nameOf, onNavigate }: { query: string; projectId: string | null; nameOf: (projectId: string) => string | undefined; onNavigate: () => void }) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const [answer, setAnswer] = useState<{ query: string; hits: Hit[] | null } | null>(null);
  const short = query.length < LEAST;
  useEffect(() => {
    if (short) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      sdk.threads.search({ query, limitPerGroup: 30, signal: stop.signal }).then(
        ({ active, archived }) => {
          if (stop.signal.aborted) return;
          const hits = [...active.results, ...archived.results].flatMap(({ thread, matches }): Hit[] => {
            // The chat's own words first: a report from its agent counts as a user's message and is shown folded.
            const said = matches.filter((m) => m.sourceSeq !== null);
            const match = said.find((m) => m.sourceKind === "assistant_message") ?? said.find((m) => m.sourceKind === "user_message");
            return match
              ? [{ threadId: thread.id, projectId: thread.projectId, title: thread.title ?? thread.titleFallback ?? tr("Без названия"), archived: thread.archivedAt !== null, seq: match.sourceSeq!, text: match.text, marks: match.highlightRanges }]
              : [];
          });
          setAnswer({ query, hits });
        },
        () => !stop.signal.aborted && setAnswer({ query, hits: null }),
      );
    }, WAIT);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [sdk, query, short]);

  const note = (words: string) => <p role="status" className="px-2.5 pt-3 text-xs text-foreground/75">{words}</p>;
  if (short) return note(tr("Введите ещё пару букв, и я поищу внутри переписки"));
  if (answer?.query !== query) return note(tr("Ищу внутри переписки"));
  if (!answer.hits) return note(tr("Поиск внутри переписки не сработал, попробуйте ещё раз"));
  const hits = answer.hits.filter((h) => !projectId || h.projectId === projectId);
  if (hits.length === 0) return note(tr("Внутри переписки этих слов нет"));
  return (
    <section aria-label={tr("В переписке")} className="ws-glass mt-4 rounded-xl p-1">
      <h2 className="px-2.5 pb-1 pt-1.5 text-sm font-semibold text-foreground">{tr("В переписке")}</h2>
      {hits.map((h) => (
        <button
          key={h.threadId}
          type="button"
          title={tr("Открыть «{0}» на этом сообщении", h.title)}
          onClick={() => {
            navigate.toThread(h.threadId, { messageSeq: h.seq });
            onNavigate();
          }}
          className={cx("block w-full cursor-pointer rounded-lg px-2.5 py-2 text-left hover:bg-foreground/5", focus)}
        >
          <span className="block truncate text-[13px] font-medium leading-5 text-foreground">{h.title}</span>
          <span className="line-clamp-2 text-xs leading-[1.45] text-foreground/80 [overflow-wrap:anywhere]">{marked(h.text, h.marks)}</span>
          <span className="block truncate text-[11px] leading-4 text-foreground/75">{[projectId ? null : nameOf(h.projectId), h.archived && tr("в архиве")].filter(Boolean).join(", ")}</span>
        </button>
      ))}
    </section>
  );
}

/** The snippet with the found words marked, without Markdown signs. */
function marked(text: string, marks: Hit["marks"]) {
  const plain = (part: string) => part.replace(/\*\*|`/g, "");
  const out = [];
  let at = 0;
  for (const { start, end } of [...marks].sort((a, b) => a.start - b.start)) {
    if (start < at) continue;
    out.push(plain(text.slice(at, start)), <mark key={start} className="rounded-sm bg-foreground/15 font-semibold text-foreground">{text.slice(start, end)}</mark>);
    at = end;
  }
  return [...out, plain(text.slice(at))];
}
