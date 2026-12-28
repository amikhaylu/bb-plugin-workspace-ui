/** Finds the files chats have made and gives them to the window. Only files
 * found here can be asked for: the window names them by id, never by path. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join, normalize, relative } from "node:path";
import { Readable } from "node:stream";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { ending, kindOf, mentions, type Kind, type Mention } from "./finds";

export interface Found {
  id: string;
  path: string;
  name: string;
  kind: Kind;
  label: string;
  size: number;
  /** When the file last changed. */
  at: number;
  /** The chats that named it, the first of them first: that one made it. */
  threads: string[];
}

type Told = Mention & { at: number };
interface Read {
  seq: number;
  all: Told[];
  /** The files its commands and changes were about, see `filesIn`. */
  worked: Set<string>;
  /** How the chat stood when it was read to the end: it has said nothing since. */
  still: string | null;
}
interface Home {
  created: number;
  workspace: string | null;
  storage: string;
}

/** Where a named file may lie. A relative name never leaves its folder. */
export function spots(mention: Mention, home: Home): string[] {
  const { path } = mention;
  if (path.startsWith("~/")) return [normalize(join(homedir(), path.slice(2)))];
  if (isAbsolute(path)) return [normalize(path)];
  return (mention.stored ? [home.storage] : [home.workspace, home.storage]).flatMap((root) => {
    if (!root) return [];
    const full = normalize(join(root, path));
    return relative(root, full).startsWith("..") ? [] : [full];
  });
}

/** A file elsewhere on the computer, only named in passing, is not the chat's:
 * it is taken when the agent gives it as a link or has worked on it. */
export function isOwn(mention: Mention, path: string, home: Home, worked: ReadonlySet<string>): boolean {
  const real = plain(path);
  const inside = [home.workspace, home.storage].some((root) => root && !relative(plain(root), real).startsWith(".."));
  return inside || !mention.passing || worked.has(real) || worked.has(basename(real));
}
/** macOS says /private/tmp where people say /tmp. */
const plain = (path: string) => normalize(path).replace(/^\/private(?=\/(tmp|var)\/)/, "");

/** The files a command is about: with their whole path, or by name alone where
 * the folder is not known, as after `cd "$OUT"`. */
export function filesIn(command: string, cwd: string | null): string[] {
  // Codex runs everything as /bin/zsh -lc "the command itself".
  const shell = /^\S*sh\s+-\w*c\s+(["'])([\s\S]*)\1$/.exec(command.trim());
  if (shell) return filesIn(shell[1] === "'" ? shell[2]!.replaceAll("'\\''", "'") : shell[2]!.replace(/\\(["\\$`])/g, "$1"), cwd);
  let folder = cwd;
  /** Folders outside the brackets: what `cd` does inside them stays there. */
  const outside: (string | null)[] = [];
  /** `echo` only says its words, until it writes them somewhere. */
  let says = false;
  /** The command that begins here is `cd`, and its folder comes next. */
  let word: "first" | "folder" | "any" = "first";
  const lies = (path: string) => (path.startsWith("~/") ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : folder && join(folder, path));
  return [...command.matchAll(/"([^"\n]+)"|'([^'\n]+)'|((?:\\.|[^\s"'`;|&<>()=])+)|([\n;|&()]+)|(>)/g)].flatMap((m) => {
    if (m[5]) return (says = false), [];
    if (m[4]) {
      for (const sign of m[4]) {
        if (sign === "(") outside.push(folder);
        if (sign === ")" && outside.length > 0) folder = outside.pop()!;
      }
      says = false;
      return (word = "first"), [];
    }
    const said = m[1] ?? m[2] ?? m[3]!.replace(/\\(.)/g, "$1");
    const was = word;
    word = was === "first" && said === "cd" ? "folder" : "any";
    if (was === "first") says = said === "echo" || said === "printf";
    if (was === "folder") return (folder = said.includes("$") || said === "-" ? null : lies(said)), [];
    if (says || !kindOf(said)) return [];
    const whole = said.includes("$") ? null : lies(said);
    return [whole ? plain(whole) : basename(said)];
  });
}

/** Files the user gave are not results. */
const GIVEN = /\/(attachments|Attachments)\//;
const MOST = 1000;

export const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", avif: "image/avif", heic: "image/heic",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", flac: "audio/flac",
};

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 24);
const run = (command: string, args: string[]) =>
  new Promise<void>((done, fail) => execFile(command, args, { timeout: 10_000 }, (error) => (error ? fail(error) : done())));

/** At most three pictures are made small at a time. */
function lane(width: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (busy >= width) await new Promise<void>((go) => waiting.push(go));
    busy++;
    try {
      return await work();
    } finally {
      busy--;
      waiting.shift()?.();
    }
  };
}

const NOTHING: Pick<Read, "all" | "worked"> = { all: [], worked: new Set() };

/** A chat at rest says nothing new until one of its times changes. What it
 * wrote last may be a moment behind them, so only a rest of some length counts. */
function stillOf(thread: { status?: string; statusChangedAt?: number | null; latestAttentionAt?: number | null; updatedAt?: number | null }): string | null {
  const times = [thread.statusChangedAt, thread.latestAttentionAt, thread.updatedAt];
  const last = Math.max(...times.map((at) => at ?? 0));
  return (thread.status === "idle" || thread.status === "error") && last > 0 && last < Date.now() - 10_000 ? times.join() : null;
}

export function createResults(bb: Pick<BbPluginApi, "sdk" | "http" | "server">, small = makeSmall) {
  const told = new Map<string, Read>();
  const reading = new Map<string, Promise<Read>>();
  const files = new Map<string, { path: string; at: number; kind: Kind }>();

  /** Reads on from where the last look ended. */
  const read = async (threadId: string, still: string | null, workspace: string | null): Promise<Read> => {
    const known: Read = told.get(threadId) ?? { seq: 0, all: [], worked: new Set(), still: null };
    if (still && known.still === still) return known;
    for (;;) {
      const events = await bb.sdk.threads.events.list({ threadId, limit: 100, order: "asc", types: ["item/completed"], ...(known.seq ? { afterSeq: known.seq } : {}) });
      for (const event of events) {
        known.seq = Math.max(known.seq, event.seq);
        const item = (event.data as { item?: { type?: string; text?: unknown; command?: unknown; cwd?: unknown; changes?: unknown; approvalStatus?: unknown } } | null)?.item;
        // What the user has not allowed was not done.
        const done = item?.approvalStatus !== "denied";
        const work = (path: unknown) => typeof path === "string" && known.worked.add(isAbsolute(path) ? plain(path) : basename(path));
        const changed = (path: unknown) => work(typeof path === "string" && workspace && !isAbsolute(path) ? join(workspace, path) : path);
        if (done && item?.type === "commandExecution" && typeof item.command === "string") filesIn(item.command, typeof item.cwd === "string" && item.cwd ? item.cwd : null).forEach(work);
        if (done && item?.type === "fileChange" && Array.isArray(item.changes)) for (const change of item.changes as { path?: unknown; movePath?: unknown }[]) [change?.path, change?.movePath].forEach(changed);
        if (item?.type === "agentMessage" && typeof item.text === "string") for (const mention of mentions(item.text)) known.all.push({ ...mention, at: event.createdAt });
      }
      told.set(threadId, known);
      if (events.length < 100) {
        known.still = still;
        return known;
      }
    }
  };
  const readOnce = (threadId: string, still: string | null, workspace: string | null) => {
    const going = reading.get(threadId) ?? read(threadId, still, workspace).finally(() => reading.delete(threadId));
    reading.set(threadId, going);
    return going;
  };

  const find = async (threadIds: readonly string[]): Promise<Found[]> => {
    const ids = [...new Set(threadIds)];
    if (ids.length === 0) return [];
    // A chat put away in the archive has not lost its files.
    const threads = (await Promise.all([false, true].map((archived) => bb.sdk.threads.list({ threadIds: ids, archived, limit: ids.length })))).flat();
    const queue = lane(6);
    /** The main chat above a chat: together with its agents it is one work. */
    const parents = new Map(threads.map((t) => [t.id, t.parentThreadId ?? null]));
    const familyOf = (id: string) => {
      const seen = new Set<string>();
      for (let up = parents.get(id); up && !seen.has(up); up = parents.get(id)) (seen.add(up), (id = up));
      return id;
    };
    const said = await Promise.all(
      threads.map((t) =>
        queue(async () => {
          const home: Home = { created: t.createdAt, workspace: (t as { environmentPath?: string | null }).environmentPath ?? null, storage: join(bb.server.experimental_dataDir, "thread-storage", basename(t.id)) };
          const { all, worked } = await readOnce(t.id, stillOf(t), home.workspace).catch(() => NOTHING);
          return { id: t.id, family: familyOf(t.id), home, all, worked };
        }),
      ),
    );
    // One file is looked at once, however often it is named.
    const looks = new Map<string, Promise<{ size: number; at: number } | null>>();
    const look = (path: string) => {
      const going = looks.get(path) ?? stat(path).then((s) => (s.isFile() ? { size: s.size, at: s.mtimeMs } : null), () => null);
      looks.set(path, going);
      return going;
    };
    const found = new Map<string, Found>();
    // A main chat names what its agents have made.
    const works = new Map<string, Set<string>>();
    for (const { family, worked } of said) {
      const all = works.get(family) ?? new Set();
      works.set(family, all);
      for (const file of worked) all.add(file);
    }
    const all = said.flatMap(({ id, family, home, all }) => all.map((mention) => ({ id, home, mention, worked: works.get(family)! }))).sort((a, b) => a.mention.at - b.mention.at);
    for (const { id, home, mention, worked } of all) {
      for (const path of spots(mention, home)) {
        if (!isOwn(mention, path, home, worked)) continue;
        const file = await look(path);
        if (!file) continue;
        // What lay there before the chat began, the chat did not make.
        if (GIVEN.test(path) || file.at < home.created - 60_000) break;
        const one = found.get(path) ?? { id: hash(path), path, name: basename(path), kind: mention.kind, label: "", size: file.size, at: Math.round(file.at), threads: [] };
        if (!one.threads.includes(id)) one.threads.push(id);
        if (mention.label) one.label = mention.label;
        found.set(path, one);
        break;
      }
    }
    const newest = [...found.values()].sort((a, b) => b.at - a.at).slice(0, MOST);
    for (const { id, path, at, kind } of newest) files.set(id, { path, at, kind });
    return newest;
  };

  bb.http.route("GET", "/result", async (context) => {
    const query = new URL(context.req.url).searchParams;
    const file = files.get(query.get("id") ?? "");
    if (!file) return new Response(null, { status: 404 });
    const thumb = query.get("small") ? await small(file.path, file.kind, file.at, query.get("small") === "wide") : null;
    // A picture nobody could make small is shown as it is, unless it is huge.
    if (query.get("small") && !thumb && (file.kind !== "image" || ((await stat(file.path).catch(() => null))?.size ?? Infinity) > 8_000_000)) return new Response(null, { status: 404 });
    return send(thumb ?? file.path, { range: context.req.header("range") ?? null, name: query.get("save") ? basename(file.path) : null });
  });
  return { find };
}

/** Sends a file, or the part of it a player asked for. */
export async function send(path: string, { range, name }: { range: string | null; name: string | null }): Promise<Response> {
  const size = await stat(path).then((s) => (s.isFile() ? s.size : null), () => null);
  if (size === null) return new Response(null, { status: 404 });
  const type = TYPES[ending(path)];
  const headers: Record<string, string> = {
    "content-type": type ?? "application/octet-stream",
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=86400",
    "x-content-type-options": "nosniff",
    // A file an agent wrote must never act as a page of bb.
    "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'",
  };
  if (name || !type) headers["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(name ?? basename(path))}`;
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (asked && (asked[1] || asked[2]) && size > 0) {
    const start = asked[1] ? +asked[1] : Math.max(0, size - +asked[2]!);
    const end = asked[1] && asked[2] ? Math.min(+asked[2], size - 1) : size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(body(path, start, end), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(size > 0 ? body(path, 0, size - 1) : null, { headers: { ...headers, "content-length": String(size) } });
}
const body = (path: string, start: number, end: number) => Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>;

const shrinking = lane(3);
const made = new Map<string, Promise<string | null>>();

const TEXTS = new Set(["md", "csv"]);

/** A picture of any file: a frame of a film or the first page of a document,
 * made by macOS itself. Texts are drawn here, so they work everywhere. */
function makeSmall(path: string, kind: Kind, at: number, wide: boolean): Promise<string | null> {
  const text = TEXTS.has(ending(path));
  if ((process.platform !== "darwin" && !text) || kind === "audio" || kind === "archive") return Promise.resolve(null);
  const id = hash(`${path}\n${at}\n${wide}`);
  const going = made.get(id) ?? shrinking(() => (text ? sheet(path, id) : shrink(path, kind, id, wide))).catch(() => null);
  made.set(id, going);
  return going;
}

const shelf = async () => {
  const folder = join(tmpdir(), "bb-workspace-ui-small");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return folder;
};

/** The beginning of a text as a sheet of paper. */
export function paper(text: string): string {
  const safe = (s: string) => s.replace(/[&<>"\u0000-\u0008\u000b-\u001f]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? "");
  const rows: string[] = [];
  let y = 26;
  for (const raw of text.split("\n")) {
    if (y > 380) break;
    const title = /^#{1,3}\s/.test(raw);
    const line = raw.replace(/^#+\s+/, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]{1,3}/g, "").replace(/^\s*[-*]\s+/, "• ").trim();
    if (!line || /^[|:\-\s]+$/.test(line)) {
      y += 9;
      continue;
    }
    const room = title ? 34 : 50;
    const words = line.split(/\s+/);
    let row = "";
    const put = () => {
      y += title ? 26 : 19;
      if (row) rows.push(`<text x="28" y="${y}"${title ? ' font-size="19" font-weight="700"' : ""}>${safe(row.slice(0, room + 8))}</text>`);
      row = "";
    };
    for (const word of words) {
      if (row && row.length + word.length >= room) put();
      row = row ? `${row} ${word}` : word;
    }
    put();
    if (title) y += 5;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 330" width="440" height="330"><rect width="440" height="330" fill="#fff"/><g font-family="-apple-system, system-ui, sans-serif" font-size="14" fill="#2b2b30">${rows.join("")}</g></svg>`;
}

async function sheet(path: string, id: string): Promise<string> {
  const out = join(await shelf(), `${id}.svg`);
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(4096), 0, 4096, 0);
    await writeFile(out, paper(buffer.subarray(0, bytesRead).toString("utf8").replace(/\uFFFD+$/, "")));
    return out;
  } finally {
    await file.close();
  }
}

async function shrink(path: string, kind: Kind, id: string, wide: boolean): Promise<string> {
  const folder = await shelf();
  const side = wide ? 1600 : 480;
  const see = ["png", "webp", "gif"].includes(ending(path));
  const out = join(folder, `${id}.${see ? "png" : "jpg"}`);
  if (await stat(out).catch(() => null)) return out;
  const desk = await mkdtemp(join(folder, "make-"));
  try {
    let source = path;
    if (kind !== "image" || ending(path) === "svg") {
      await run("/usr/bin/qlmanage", ["-t", "-s", String(Math.max(side, 640)), "-o", desk, path]);
      const [drawn] = await readdir(desk);
      if (!drawn) throw new Error("no preview");
      source = join(desk, drawn);
    }
    const ready = join(desk, `ready.${see ? "png" : "jpg"}`);
    await run("/usr/bin/sips", ["-s", "format", see ? "png" : "jpeg", ...(see ? [] : ["-s", "formatOptions", "75"]), "-Z", String(side), source, "--out", ready]);
    await rename(ready, out);
    return out;
  } finally {
    await rm(desk, { recursive: true, force: true });
  }
}
