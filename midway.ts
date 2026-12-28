import { plain } from "./plain";

/** What a chat writes between two commands comes from Claude as a "thought",
 * and bb folds a finished thought into one grey word, whatever it says. Here
 * such words are told from real thoughts. */
export interface Row {
  id: string;
  kind: string;
  operationKind?: string | undefined;
  status?: string | null | undefined;
  detail?: string | null | undefined;
}
/** What stands between two messages of a chat, in order. */
export interface Run {
  ids: string[];
  /** By place: the words the chat has for the user, null for anything else. */
  words: (string | null)[];
  /** At the end of the chat, where more may still come. */
  open: boolean;
}

const isThought = (row: Row | undefined) => row?.kind === "system" && row.operationKind === "reasoning" && row.status === "completed";

/** Claude thinks in English and then writes to the user in his language. */
export const isForeign = (text: string) => {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters > 0 && (text.match(/\p{Script=Latin}/gu)?.length ?? 0) * 2 < letters;
};

/** Words for the user come right after a thought, which is never split in two
 * itself; without a thought before them only the language tells. */
export const isSaid = (row: Row, before: Row | undefined) => isThought(row) && !!row.detail?.trim() && (isThought(before) || isForeign(row.detail));

/** Without the marks of Markdown, but with its paragraphs and lists. */
export const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => (/^\s*[-*+]\s/.test(line) ? "• " : (line.match(/^\s*\d+[.)]\s/)?.[0].trimStart() ?? "")) + plain(line.replace(/^\s*\d+[.)]\s/, "")))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4_000);

/** A report that comes while the chat is writing stands below its words, so
 * these are put into a run that seemed to be over. */
const OPEN = 3;

/** `last`: these rows are the end of the chat. */
export function runsOf(rows: readonly Row[], last = true): Run[] {
  const runs: Run[] = [];
  let run: Run | null = null;
  rows.forEach((row, i) => {
    if (row.kind === "conversation") {
      run = null;
      return;
    }
    if (!run) runs.push((run = { ids: [], words: [], open: false }));
    run.ids.push(row.id);
    run.words.push(isSaid(row, run.ids.length > 1 ? rows[i - 1] : undefined) ? linesOf(row.detail!) : null);
  });
  if (last) for (const one of runs.slice(-OPEN)) one.open = true;
  return runs;
}

/** What bb has drawn of a run: single rows, and groups by their first row.
 * Tells what each of them holds of the chat's words. */
export function wordsIn(run: Run, drawn: readonly string[]): Map<string, string[]> {
  const starts = drawn.map((id) => run.ids.indexOf(id)).filter((i) => i >= 0).sort((a, b) => a - b);
  return new Map(starts.map((from, n) => [run.ids[from]!, run.words.slice(from, starts[n + 1] ?? run.ids.length).filter((w) => w !== null)]));
}
