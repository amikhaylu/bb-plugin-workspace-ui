/** Skills and ready-made agents in a GitHub repository, however large: the
 * list of files comes first, the files themselves only for what is looked at
 * or taken. Nothing from the repository is run. */
import { execFile } from "node:child_process";
import { copyFile, lstat, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Link } from "./link";
import { search, type Kind } from "./where";

export interface Find {
  /** The skill's folder ("" is the whole repository) or the agent's file. */
  path: string;
  kind: Kind;
  name: string;
  about: string;
}

const unquote = (text: string) => {
  const t = text.trim();
  if (/^".*"$/s.test(t)) { try { return String(JSON.parse(t)); } catch { return t.slice(1, -1); } }
  return /^'.*'$/s.test(t) ? t.slice(1, -1).replaceAll("''", "'") : t.replace(/\s+#.*$/, "");
};
/** The head of a SKILL.md or of an agent's file, and what follows it. */
export function readHead(text: string): { name: string; about: string; body: string } {
  const [, head = "", body = text] = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text) ?? [];
  const get = (key: string) => {
    const [, first = "", rest = ""] = new RegExp(`^${key}:[ \\t]*(.*)((?:\\r?\\n(?:[ \\t]+.*|[ \\t]*))*)`, "m").exec(head) ?? [];
    const lines = rest.split(/\r?\n/).map((l) => l.trim());
    return unquote((/^[|>][+-]?\d*$/.test(first.trim()) ? lines : [first, ...lines]).join(" ")).replace(/\s+/g, " ").trim();
  };
  return { name: oneLine(get("name"), 80), about: oneLine(get("description"), 1024), body: body.trim() };
}
/** Words that go into a list agents read stay one plain line. */
export const oneLine = (text: string, most: number) => text.replace(/[\p{Cc}\p{Cf}`]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, most);

const NOT_AGENT = /^(readme|licen[sc]e|contributing|contributors|changelog|security|support|code_of_conduct|claude|agents|gemini|install|installation|quickstart|notice|roadmap|todo|index|skill)([._-][a-z]{2}([_-][a-z]{2,4})?)?\.md$/i;
/** What the paths alone tell: folders with a SKILL.md, and files that may be
 * agents. A folder called "agents" settles where those are. */
export function sort(paths: readonly string[]): { skills: string[]; agents: string[] } {
  const rank = (p: string) => (/(^|\/)\./.test(p) ? 1 : 0);
  const skills = paths.filter((p) => basename(p) === "SKILL.md").map((p) => (dirname(p) === "." ? "" : dirname(p)));
  const roots = new Set(skills.filter(Boolean));
  const inSkill = (p: string) => { for (let d = dirname(p); d !== "."; d = dirname(d)) if (roots.has(d)) return true; return false; };
  const texts = paths.filter((p) => p.endsWith(".md") && !NOT_AGENT.test(basename(p)) && !inSkill(p) && !/(^|\/)(\.github|node_modules|docs?)\//.test(p));
  const named = texts.filter((p) => /(^|\/)(sub-?)?agents?\//i.test(p));
  const visible = (named.length > 0 ? named : texts.filter((p) => rank(p) === 0)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return { skills: skills.sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b)), agents: visible };
}

type Git = (args: string[], cwd: string, input?: string) => Promise<string>;
/** Git without hooks, links, submodules, large-file filters or questions. */
const git: Git = (args, cwd, input) =>
  new Promise((done, fail) => {
    const own = ["core.hooksPath=/dev/null", "core.symlinks=false", "core.fsmonitor=false", "protocol.ext.allow=never", "submodule.recurse=false", "advice.detachedHead=false"].flatMap((c) => ["-c", c]);
    const child = execFile(
      "git",
      ["--literal-pathspecs", ...own, ...args],
      { cwd, timeout: 60_000, maxBuffer: 128 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1", GCM_INTERACTIVE: "never", GIT_ASKPASS: "", SSH_ASKPASS: "" } },
      (error, stdout) => (error ? fail(error) : done(stdout)),
    );
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input ?? "");
  });

const PAGE = 60;
/** Up to this many files are read at once, to leave out what is no agent. */
const READ = 400;

/** A repository that is being looked through; it is forgotten after a while. */
export class Shelf {
  private constructor(readonly link: Link, readonly dir: string, private readonly files: Map<string, string>, private found: Find[], private readonly run: Git) {}

  static async open(link: Link, dir: string, address = `https://github.com/${link.repo}.git`, run = git): Promise<Shelf> {
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    await run(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--single-branch", "--no-tags", "--no-recurse-submodules", ...(link.ref ? ["--branch", link.ref] : []), "--", address, "repo"], dir);
    // Plain files and their ids: a link or another repository inside is not taken.
    const files = new Map(
      (await run(["ls-tree", "-r", "-z", "HEAD"], join(dir, "repo"))).split("\0").flatMap((row) => {
        const [, oid, path] = /^100\d{3} blob ([0-9a-f]+)\t([^]+)$/.exec(row) ?? [];
        return oid && path && (!link.path || path === link.path || path.startsWith(`${link.path}/`)) ? [[path, oid] as const] : [];
      }),
    );
    const { skills, agents } = sort([...files.keys()]);
    const plain = (path: string, kind: Kind): Find => ({ path, kind, name: kind === "skill" ? basename(path) || basename(link.repo) : basename(path, ".md"), about: "" });
    const shelf = new Shelf(link, dir, files, [...skills.map((p) => plain(p, "skill")), ...agents.map((p) => plain(p, "agent"))], run);
    if (link.want) await shelf.pick(link.want);
    else if (shelf.found.length <= READ) await shelf.settle();
    return shelf;
  }

  /** Asked for all at once: git left to itself brings them one by one. */
  private async bring(paths: readonly string[]) {
    const repo = join(this.dir, "repo");
    const known = paths.filter((p) => this.files.has(p) && !this.here.has(p));
    if (known.length === 0) return;
    await this.run(["-c", "fetch.negotiationAlgorithm=noop", "fetch", "--quiet", "origin", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--filter=blob:none", "--stdin"], repo, `${[...new Set(known.map((p) => this.files.get(p)!))].join("\n")}\n`);
    await this.run(["checkout", "--quiet", "HEAD", "--pathspec-from-file=-", "--pathspec-file-nul"], repo, known.join("\0"));
    for (const p of known) this.here.add(p);
  }
  private readonly here = new Set<string>();
  private file = (find: Find) => (find.kind === "agent" ? find.path : join(find.path, "SKILL.md"));
  /** Brings the files of these here and fills in their names and words. */
  private async read(finds: readonly Find[]): Promise<Find[]> {
    const repo = join(this.dir, "repo");
    const bare = finds.filter((f) => !f.about);
    await this.bring(bare.map(this.file));
    return Promise.all(
      finds.map(async (find) => {
        if (find.about) return find;
        const head = readHead(await readFile(join(repo, this.file(find)), "utf8").catch(() => ""));
        return { ...find, name: head.name || find.name, about: head.about };
      }),
    );
  }
  /** Leaves what describes itself, and one of each name. */
  private async settle() {
    const seen = new Set<string>();
    this.found = (await this.read(this.found)).filter((f) => {
      const key = `${f.kind} ${f.name.toLowerCase()}`;
      return f.about && !seen.has(key) && seen.add(key);
    });
    this.found.sort((a, b) => a.name.localeCompare(b.name));
  }
  private async pick(want: string) {
    const skills = this.found.filter((f) => f.kind === "skill");
    const likely = await this.read(skills.filter((f) => f.name === want));
    const exact = likely.find((f) => f.name === want) ?? (await this.read(skills.slice(0, 2000))).find((f) => f.name === want);
    this.found = exact ? [exact] : [];
  }

  /** One page of what was found, by words. */
  async look(kind: Kind, query: string): Promise<{ total: number; finds: Find[] }> {
    const own = search(this.found.filter((f) => f.kind === kind), query);
    const page = await this.read(own.slice(0, PAGE));
    const read = new Map(page.map((f) => [f.path, f]));
    this.found = this.found.map((f) => (f.kind === kind && read.get(f.path)) || f);
    return { total: own.length, finds: page };
  }

  /** All of them by these words, as many as may be taken at once. */
  async all(kind: Kind, query: string) {
    return this.read(search(this.found.filter((f) => f.kind === kind), query).slice(0, READ));
  }
  private inside = (find: Find) => (find.kind === "agent" ? [find.path] : [...this.files.keys()].filter((p) => !find.path || p.startsWith(`${find.path}/`)));
  /** Finds these again by path and brings all of their files at once. */
  async pickUp(wanted: readonly Pick<Find, "path" | "kind">[]): Promise<Find[]> {
    const finds = await this.read(wanted.map((w) => this.found.find((f) => f.path === w.path && f.kind === w.kind)).filter((f) => f !== undefined));
    const own = finds.map(this.inside);
    if (finds.length === 0 || own.some((files) => files.length > FILES) || own.flat().length > 5 * FILES) throw new Error("Nothing to take, or too much of it");
    await this.bring(own.flat());
    return finds;
  }
  /** Copies one of those out: a skill with its whole folder. */
  async take({ path, kind }: Find, to: string) {
    const from = join(this.dir, "repo", path);
    if (kind === "skill") return copyTree(from, to);
    await mkdir(to, { recursive: true });
    await copyFile(from, join(to, "agent.md"));
  }
  close = () => rm(this.dir, { recursive: true, force: true });
}

const FILES = 1000;
const BYTES = 40 * 1024 * 1024;
/** Copies plain files and folders, never links, within limits. */
export async function copyTree(from: string, to: string) {
  let files = 0;
  let bytes = 0;
  const walk = async (dir: string, out: string, depth: number) => {
    if (depth > 12) throw new Error("The folder is too deep");
    await mkdir(out, { recursive: true });
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".DS_Store") continue;
      const [source, target] = [join(dir, entry.name), join(out, entry.name)];
      if (entry.isDirectory()) await walk(source, target, depth + 1);
      else if (entry.isFile()) {
        bytes += (await lstat(source)).size;
        if (++files > FILES || bytes > BYTES) throw new Error("The folder is too large");
        await copyFile(source, target);
      }
    }
  };
  await walk(from, to, 0);
}
