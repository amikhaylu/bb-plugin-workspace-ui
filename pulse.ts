/** What an agent is doing right now and what it did before, told from bb's own
 * record of its steps. Read on the server, worded in the window. */
import { plain } from "./plain";

export type StepKind =
  | "say" | "think" | "read" | "edit" | "look" | "draw" | "web" | "test" | "git" | "build" | "video" | "run" | "help" | "plan" | "wait" | "tidy" | "tool";
export interface Step {
  id: string;
  kind: StepKind;
  /** A file, a question, the words said; a command as it was typed. */
  what: string;
  at: number;
  /** Begun and not finished yet. */
  live: boolean;
}
export interface Todos {
  done: number;
  total: number;
  now: string | null;
}
export interface Pulse {
  /** Newest first. */
  steps: Step[];
  todos: Todos | null;
}

type Item = { type: string; id: string; [field: string]: unknown };
export interface StepEvent {
  type: string;
  createdAt: number;
  data: unknown;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const file = (path: unknown) => text(path).split("/").pop() ?? "";
const short = (value: string, most = 240) => (value.length > most ? `${value.slice(0, most - 1)}…` : value);

const COMMANDS: [StepKind, RegExp][] = [
  ["test", /\b(vitest|jest|pytest|unittest|playwright test|mocha|rspec|(npm|pnpm|yarn|bun)( run)?( -s)? test|(go|cargo|swift) test)\b/],
  ["git", /\bgit( -\S+)* (add|commit|push|pull|merge|rebase|checkout|switch|stash|cherry-pick)\b/],
  ["build", /\b((npm|pnpm|yarn|bun) (run )?build|tsc|vite build|webpack|cargo build|xcodebuild|docker build|make)\b/],
  ["video", /\b(ffmpeg|ffprobe|remotion|hyperframes)\b/],
  ["edit", /\bapply_patch\b|\bsed -i\b|(^|[;&|]\s*)(cat|tee)( -a)? ?>/],
  ["wait", /\bsleep \d/],
  ["web", /\b(curl|wget)\b/],
  ["read", /^\s*(rg|grep|ls|cat|head|tail|find|wc|sed -n|git( -\S+)* (log|diff|show|status))\b/],
];

/** The command without the shell around it and the folder it starts in. */
function bare(command: string) {
  const inner = /^\S*(?:ba|z)?sh -l?c (["'])([\s\S]*)\1$/.exec(command.trim())?.[2] ?? command;
  return inner.replace(/^\s*(?:cd [^;&\n]+(?:;|&&|\n)\s*)+/, "").trim();
}

function stepOf(item: Item): [StepKind, string] | null {
  switch (item.type) {
    case "agentMessage":
      return ["say", short(plain(text(item.text)))];
    case "reasoning": {
      const said = [item.content, item.summary].map((part) => (Array.isArray(part) ? part.filter((p) => typeof p === "string").join(" ") : "")).find((part) => part.trim());
      return ["think", short(plain(said ?? ""))];
    }
    case "commandExecution": {
      const command = bare(text(item.command));
      return [COMMANDS.find(([, sign]) => sign.test(command))?.[0] ?? "run", short(text(item.description) || command.split("\n")[0]!, 160)];
    }
    case "fileRead":
      return ["read", file(item.path)];
    case "listFiles":
    case "search":
      return ["read", short(text(item.query) || file(item.path), 80)];
    case "fileChange":
      return ["edit", (Array.isArray(item.changes) ? [...new Set(item.changes.map((c) => file((c as { path?: unknown }).path)))] : []).slice(0, 3).join(", ")];
    case "imageView":
      return ["look", file(item.path)];
    case "imageGeneration":
      return ["draw", ""];
    case "webSearch":
      return ["web", short(text(item.query) || (Array.isArray(item.queries) ? text(item.queries[0]) : ""), 80)];
    case "webFetch":
      return ["web", text(item.url).replace(/^https?:\/\/(www\.)?/, "").split("/")[0] ?? ""];
    case "delegation":
      return ["help", short(text(item.description), 80)];
    case "plan":
    case "planSteps":
      return ["plan", ""];
    case "contextCompaction":
      return ["tidy", ""];
    case "toolCall":
      return ["tool", text(item.tool)];
    default:
      return null;
  }
}

/** Steps from events read newest first. A step is recorded when it starts and
 * once more when it ends; the later record is the one that counts. */
export function readSteps(events: readonly StepEvent[]): Step[] {
  const seen = new Set<string>();
  const steps: Step[] = [];
  for (const event of events) {
    const item = (event.data as { item?: Item } | null)?.item;
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    if ((item.presentation as { suppress?: boolean } | undefined)?.suppress) continue;
    const step = stepOf(item);
    if (step) steps.push({ id: item.id, kind: step[0], what: step[1], at: event.createdAt, live: event.type === "item/started" });
  }
  return steps;
}

export interface Deeds {
  id: string;
  kind: StepKind;
  what: string[];
  count: number;
  at: number;
  /** The newest of them is not finished yet. */
  live: boolean;
}
/** The way so far: the same thing done several times in a row is one line, and
 * silent thinking is left out. */
export function journal(steps: readonly Step[]): Deeds[] {
  const lines: Deeds[] = [];
  for (const { id, kind, what, at, live } of steps) {
    if ((kind === "think" || kind === "say") && !what) continue;
    const last = lines.at(-1);
    if (last && last.kind === kind && kind !== "say" && kind !== "think") {
      last.count++;
      if (what && !last.what.includes(what)) last.what.push(what);
    } else lines.push({ id, kind, what: what ? [what] : [], count: 1, at, live });
  }
  return lines;
}
