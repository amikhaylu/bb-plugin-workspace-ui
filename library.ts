/** Skills and ready-made agents for every project, a group or one of them.
 * They are kept here, in the plugin's own folder, and each chat is told of its
 * own: nothing is written into the user's repositories. What the user keeps
 * elsewhere on the computer is shown and may be given further, never moved. */
import { createHash, randomBytes } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { Board } from "./board";
import { parseLink } from "./link";
import { copyTree, oneLine, readHead, Shelf } from "./shelf";
import { telling } from "./telling";
import { ALL, groupPlace, projectPlace, search, working, type Item, type Kind } from "./where";

export const kindSchema = z.enum(["skill", "agent"]);
export const placesSchema = z.array(z.string().regex(/^(all|(group|project):.{1,200})$/)).max(600);
export const itemSchema = z.object({
  id: z.string(),
  kind: kindSchema,
  name: z.string(),
  about: z.string(),
  places: placesSchema,
  home: z.string().nullable(),
  readers: z.array(z.string()),
  from: z.string().nullable(),
});
export const findSchema = z.object({ path: z.string().max(1000), kind: kindSchema, name: z.string(), about: z.string() });
/** `path`: where the user keeps the file; null for what is kept here, in the
 * folder `dir`, or in one named after the id. */
const entrySchema = itemSchema.extend({ path: z.string().nullable(), dir: z.string().regex(/^k_[\da-f]+\.[\da-f]+$/).optional().catch(undefined) });
type Entry = z.infer<typeof entrySchema>;

const FRESH = 30_000;
const PART = 200_000;
/** So long a repository that was opened is taken as it was then. */
const IDLE = 10 * 60_000;
const idOf = (path: string) => `f_${createHash("sha256").update(path).digest("hex").slice(0, 20)}`;

export function createLibrary(bb: BbPluginApi, board: () => Board, home = homedir()) {
  const root = () => bb.storage.experimental_directory();
  let kept: Entry[] = [];
  const folderFor = (e: Pick<Entry, "id" | "dir">) => join(root(), "library", e.dir ?? e.id);
  const fileOf = (e: Entry) => e.path ?? join(folderFor(e), e.kind === "skill" ? "SKILL.md" : "agent.md");
  /** bb takes 256 KB of one value at most. A bigger collection lies in parts,
   * and `library` names them. It is written last and the old parts go after
   * it, so whatever fails, the list is the old one or the new one whole. */
  let lying: string[] = [];
  /** Parts that could not be read this time stay in the list for the next. */
  let missing: string[] = [];
  const drop = (names: readonly string[]) => Promise.all(names.map((name) => bb.storage.kv.delete(name).catch(() => undefined)));
  const write = async (all: readonly Entry[]) => {
    const parts: Entry[][] = [[]];
    let size = 0;
    for (const e of all) {
      const more = Buffer.byteLength(JSON.stringify(e)) + 1;
      if (size + more > PART) {
        parts.push([]);
        size = 0;
      }
      size += more;
      parts.at(-1)!.push(e);
    }
    const names = parts.length > 1 || missing.length > 0 ? parts.map(() => `library:${randomBytes(6).toString("hex")}`) : [];
    try {
      for (const [n, name] of names.entries()) await bb.storage.kv.set(name, parts[n]);
      await bb.storage.kv.set("library", names.length > 0 ? { parts: [...names, ...missing] } : parts[0]);
    } catch (error) {
      await drop(names);
      throw error;
    }
    const old = lying;
    lying = names;
    await drop(old);
  };
  /** Folders a change has made, and those nothing needs once it is written. */
  let brought: string[] = [];
  let spent: string[] = [];
  const clear = (folders: readonly string[]) => Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true }).catch(() => undefined)));
  let queue: Promise<unknown> = Promise.resolve();
  const change = <T>(deed: () => Promise<T>): Promise<T> => {
    const next = queue.then(async () => {
      const before = kept;
      [brought, spent] = [[], []];
      // What was done before something failed is kept too.
      try {
        return await deed();
      } finally {
        if (kept !== before) {
          // The window shows what will be there after a restart, and no more.
          await write(kept).catch(async (error: unknown) => {
            kept = before;
            await clear(brought);
            throw error;
          });
          await clear(spent);
          bb.realtime.publish("library", null);
        }
      }
    });
    queue = next.catch(() => undefined);
    return next;
  };

  /** Agents' files in one folder and the folders inside it. */
  const agentFiles = async (dir: string, depth = 0): Promise<string[]> => {
    const all = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const lists = await Promise.all(
      all.filter((e) => !e.name.startsWith(".")).map(async (e) => {
        const path = join(dir, e.name);
        const real = e.isSymbolicLink() ? await stat(path).catch(() => null) : e;
        return real?.isDirectory() && depth < 3 ? agentFiles(path, depth + 1) : real?.isFile() && e.name.endsWith(".md") ? [path] : [];
      }),
    );
    return lists.flat().slice(0, 2000);
  };
  const agentsAt = async (base: string, place: string, folders: [string, string][]): Promise<Entry[]> => {
    const lists = await Promise.all(
      folders.map(async ([folder, reader]) =>
        Promise.all(
          (await agentFiles(join(base, folder))).map(async (path): Promise<Entry | null> => {
            const head = readHead(await readFile(path, "utf8").catch(() => ""));
            return head.about ? { id: idOf(path), kind: "agent", name: head.name || basename(path, ".md"), about: head.about, places: [], home: place, readers: [reader], from: null, path } : null;
          }),
        ),
      ),
    );
    return lists.flat().filter((e) => e !== null);
  };

  type Brought = Pick<Item, "name" | "about">;
  let seen: { at: number; found: Promise<{ entries: Entry[]; plugins: Brought[] }> } | null = null;
  /** What lies on this computer outside the plugin. */
  const scan = async () => {
    const projects = await bb.sdk.projects.list().catch(() => []);
    const entries = new Map<string, Entry>();
    const plugins = new Map<string, Brought>();
    const lists = await Promise.all(
      projects.map(async (project) => ({
        project,
        skills: await bb.sdk.skills.list({ projectId: project.id, environmentId: null }).then((r) => r.skills, () => []),
      })),
    );
    for (const { project, skills } of lists) {
      for (const s of skills) {
        if (s.scope === "plugin" || s.scope === "bb-builtin") {
          plugins.set(s.name, { name: oneLine(s.name, 80), about: oneLine(s.description ?? "", 300) });
          continue;
        }
        // A trash, a program's own copies and what its plugins bring are no
        // skills of the user's.
        if (/\/(synced|installed-plugins|skills\/(.+\/)?\.[^/]+)\//.test(s.filePath) || s.name.startsWith(".")) continue;
        const place = s.scope.endsWith("-project") ? projectPlace(project.id) : ALL;
        const id = idOf(s.filePath);
        entries.set(id, { id, kind: "skill", name: oneLine(s.name, 80), about: oneLine(s.description ?? "", 1024), places: [], home: place, readers: s.scope.startsWith("bb-") ? ["*"] : s.providers.slice(0, 20), from: null, path: s.filePath });
      }
    }
    const agents = await Promise.all([
      agentsAt(home, ALL, [[".claude/agents", "claude-code"], [".config/opencode/agent", "acp-opencode"], [".config/opencode/agents", "acp-opencode"]]),
      ...projects.flatMap((p) => p.sources.filter((s) => s.isDefault && "path" in s && s.path !== home).map((s) => agentsAt((s as { path: string }).path, projectPlace(p.id), [[".claude/agents", "claude-code"], [".opencode/agent", "acp-opencode"], [".opencode/agents", "acp-opencode"]]))),
    ]);
    for (const e of agents.flat()) entries.set(e.id, e);
    return { entries: [...entries.values()], plugins: [...plugins.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  };
  const found = () => {
    if (!seen || Date.now() - seen.at > FRESH) seen = { at: Date.now(), found: scan().catch(() => ({ entries: [], plugins: [] })) };
    return seen.found;
  };

  const shelves = new Map<string, { shelf: Promise<Shelf>; at: number }>();
  const shelf = (text: string): Promise<Shelf> => {
    const link = parseLink(text);
    if (!link) return Promise.reject(new Error("This is not a link to a repository on GitHub"));
    const key = JSON.stringify(link);
    for (const [k, s] of shelves) if (k !== key && (Date.now() - s.at > IDLE || shelves.size > 3)) (shelves.delete(k), void s.shelf.then((one) => one.close(), () => undefined));
    const known = shelves.get(key);
    if (known && Date.now() - known.at < IDLE) return known.shelf;
    void known?.shelf.then((one) => one.close(), () => undefined);
    const opened = Shelf.open(link, join(root(), "looking", randomBytes(6).toString("hex")));
    shelves.set(key, { shelf: opened, at: Date.now() });
    opened.catch(() => shelves.delete(key));
    return opened;
  };

  /** Puts files under a new or a known entry. Called inside `change`. */
  const put = async (find: Pick<Entry, "kind" | "name" | "about" | "from">, places: readonly string[], bring: (to: string) => Promise<unknown>) => {
    const known = kept.find((e) => e.path === null && e.kind === find.kind && (find.from ? e.from === find.from : e.from === null && e.name === find.name));
    const id = known?.id ?? `k_${randomBytes(8).toString("hex")}`;
    // A new version lies beside the old one until the list is written.
    const dir = known ? `${id}.${randomBytes(4).toString("hex")}` : undefined;
    const to = folderFor({ id, dir });
    try {
      await bring(to);
    } catch (error) {
      await clear([to]);
      throw error;
    }
    brought.push(to);
    if (known) spent.push(folderFor(known));
    const all = [...new Set([...(known?.places ?? []), ...places])];
    const next: Entry = { id, kind: find.kind, name: oneLine(find.name, 80), about: oneLine(find.about, 1024), places: all.includes(ALL) ? [ALL] : all, home: null, readers: [], from: find.from, path: null, ...(dir ? { dir } : {}) };
    kept = known ? kept.map((e) => (e === known ? next : e)) : [...kept, next];
    return next;
  };

  const strip = ({ path: _, dir: __, ...item }: Entry): Item => item;
  const lib = {
    async start() {
      const head = await bb.storage.kv.get("library");
      // Only the parts written here: what else a damaged list names is not the library's.
      const names = Array.isArray(head) ? [] : (z.object({ parts: z.array(z.unknown()) }).safeParse(head).data?.parts ?? []).filter((name): name is string => typeof name === "string" && /^library:./.test(name));
      const parts = Array.isArray(head) ? [head] : await Promise.all(names.map((name) => Promise.resolve().then(() => bb.storage.kv.get(name)).catch(() => (missing.push(name), undefined))));
      // A part that cannot be read is left where it is.
      lying = names.filter((_, n) => Array.isArray(parts[n]));
      // One record of another shape does not cost the others.
      kept = parts.flatMap((part) => (Array.isArray(part) ? part : [])).flatMap((e) => entrySchema.safeParse(e).data ?? []);
      await rm(join(root(), "looking"), { recursive: true, force: true }).catch(() => undefined);
    },
    async list(): Promise<{ items: Item[]; plugins: Brought[] }> {
      const { entries, plugins } = await found();
      const placed = new Map(kept.map((e) => [e.id, e]));
      const own = kept.filter((e) => e.path === null || !entries.some((f) => f.id === e.id));
      // A file the user has deleted is gone from the list too.
      const alive = await Promise.all(own.map(async (e) => e.path === null || (await stat(e.path).then(() => true, () => false))));
      return { items: [...own.filter((_, i) => alive[i]), ...entries.map((f) => ({ ...f, places: placed.get(f.id)?.places ?? [] }))].map(strip), plugins };
    },
    place: async (id: string, places: string[]) => {
      const { entries } = await found();
      return change(async () => {
        const now = kept.find((e) => e.id === id) ?? entries.find((e) => e.id === id);
        if (!now) throw new Error("There is no such skill or agent");
        const next = { ...now, places: places.includes(ALL) ? [ALL] : [...new Set(places)] };
        const rest = kept.filter((e) => e.id !== id);
        // Nothing is kept of a file that is not ours and not given further.
        kept = next.path !== null && next.places.length === 0 ? rest : [...rest, next];
        return null;
      });
    },
    async remove(id: string) {
      return change(async () => {
        const gone = kept.find((e) => e.id === id);
        kept = kept.filter((e) => e.id !== id);
        // Its files go only once the list is written: a removal that failed loses nothing.
        if (gone?.path === null) spent.push(folderFor(gone));
        return null;
      });
    },
    /** A group that is gone gives nothing to anyone. */
    async regroup(groups: readonly string[]) {
      const dead = (p: string) => p.startsWith("group:") && !groups.some((g) => groupPlace(g) === p);
      if (kept.some((e) => e.places.some(dead))) await change(async () => void (kept = kept.map((e) => ({ ...e, places: e.places.filter((p) => !dead(p)) })).filter((e) => e.path === null || e.places.length > 0)));
    },
    look: async (link: string, kind: Kind, query: string) => {
      const open = await shelf(link);
      const [here, other] = [await open.look(kind, query), await open.look(kind === "skill" ? "agent" : "skill", "")];
      return { repo: open.link.repo, ...here, other: other.total };
    },
    /** `all`: everything of a kind by these words instead of a list. */
    async add(link: string, finds: { path: string; kind: Kind }[], places: string[], all?: { kind: Kind; query: string }) {
      const open = await shelf(link);
      const picked = await open.pickUp(all ? await open.all(all.kind, all.query) : finds.length > 0 ? finds : (await open.look("skill", "")).finds.slice(0, 1));
      return change(async () => {
        const done: Entry[] = [];
        for (const find of picked) done.push(await put({ ...find, from: [open.link.repo, find.path].filter(Boolean).join("/") }, places, (to) => open.take(find, to)));
        return done.map(strip);
      });
    },
    /** A folder with a SKILL.md, or one agent's file, from this computer. */
    async addFile(path: string, places: string[]) {
      const at = await stat(path).catch(() => null);
      const file = at?.isDirectory() ? join(path, "SKILL.md") : path;
      const kind: Kind = basename(file) === "SKILL.md" ? "skill" : "agent";
      const text = at ? await readFile(file, "utf8").catch(() => null) : null;
      if (text === null || !file.endsWith(".md")) throw new Error("No SKILL.md and no agent's .md file there");
      const { name, about } = readHead(text);
      if (!name || !about) throw new Error("The file has to begin with a name and a description between lines of ---");
      return change(async () => strip(await put({ kind, name, about, from: null }, places, (to) => (kind === "skill" ? copyTree(dirname(file), to) : mkdir(to, { recursive: true }).then(() => copyFile(file, join(to, "agent.md")))))));
    },
    async file(id: string) {
      const entry = kept.find((e) => e.id === id) ?? (await found()).entries.find((e) => e.id === id);
      return entry ? fileOf(entry) : null;
    },
    tell: (projectId: string, agent: string | undefined, main: boolean, lang: "ru" | "en") => (kept.length === 0 ? null : telling(working(kept, projectId, board(), agent), main, lang)),
    /** By name: what works here comes first, then all there is. */
    async read(kind: Kind, name: string, projectId: string | undefined) {
      const same = (e: { kind: Kind; name: string }) => e.kind === kind && e.name.toLowerCase() === name.trim().toLowerCase();
      const entry = (projectId ? working(kept, projectId, board()).find(same) : undefined) ?? kept.find(same) ?? (await found()).entries.find(same);
      const text = entry ? await readFile(fileOf(entry), "utf8").catch(() => null) : null;
      return entry && text !== null ? { folder: dirname(fileOf(entry)), text, body: readHead(text).body } : null;
    },
    here: (projectId: string | undefined, query: string) => search(projectId ? working(kept, projectId, board()) : kept, query).map((e) => ({ kind: e.kind, name: e.name, about: e.about })),
  };
  return lib;
}
export type Library = ReturnType<typeof createLibrary>;
/** A path given on the command line, taken from where the command runs. */
export const pathFrom = (cwd: string | undefined, path: string) => (isAbsolute(path) ? path : join(cwd ?? "/", path));
