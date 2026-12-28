/** Answers that bb folds away. Of a finished turn it leaves only the last
 * words, so an answer that was ready before an agent's report came goes under
 * "Worked for" together with the commands, although it was written for the
 * user. Here such answers are told from the small notes on the way. */

/** A row of bb's timeline, as far as it matters here. */
export interface Line {
  id: string;
  kind: string;
  role?: string | undefined;
  initiator?: string | null | undefined;
  operationKind?: string | undefined;
  systemMessageKind?: string | null | undefined;
  text?: string | null | undefined;
}
export interface Answer {
  id: string;
  text: string;
}

/** Letters of a note; anything longer is an answer, wherever it stands. */
const NOTE = 400;

/** Written by the user, not by bb or an agent. */
export const isTyped = (row: Line) => row.kind === "conversation" && row.role === "user" && row.initiator === "user";
const isWords = (row: Line | undefined) => row?.kind === "conversation" && row.role === "assistant";
const isThought = (row: Line) => row.operationKind === "reasoning";
/** What bb itself notes between the rows, such as a new connection: nobody has
 * said or done anything there. */
const isNotice = (row: Line) => row.kind === "system";
/** bb hands an agent the results of its own tools as messages too: those are
 * steps of its work, and what it said before them was a note. */
const OWN_STEPS = new Set(["tool-result-delivered", "environment-directory-updated"]);

/** `rows`: what stood in the turn before the message `id`, in order. Tells the
 * answers among them that bb hides and that no other message has above it. */
export function foldedBefore(rows: readonly Line[], id: string): Answer[] {
  const own = rows.findIndex((row) => row.id === id);
  const before = (own < 0 ? rows : rows.slice(0, own)).filter((row) => !isThought(row));
  // After a message of the user bb begins to count anew.
  const typed = before.map(isTyped).lastIndexOf(true);
  const list = before.slice(typed + 1);
  // Of two messages in a row bb hides neither, and the first has its own past.
  if (isWords(list.at(-1))) return [];
  return list.flatMap((row, i) => {
    const text = row.text ?? "";
    const next = list.slice(i + 1).find((later) => !isNotice(later));
    const stopped = !next || (next.kind === "conversation" && next.role === "user" && !OWN_STEPS.has(next.systemMessageKind ?? ""));
    return isWords(row) && text.trim() && (stopped || text.length >= NOTE) ? [{ id: row.id, text }] : [];
  });
}
