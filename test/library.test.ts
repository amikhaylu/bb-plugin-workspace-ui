import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createFakePluginHost, makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { parseLink } from "../link";
import { createLibrary } from "../library";
import plugin from "../server";
import { copyTree, readHead, sort } from "../shelf";
import { telling, WRITING } from "../telling";
import { toggled, working, type Item } from "../where";

let home = "";
const put = async (path: string, text: string) => {
  await mkdir(dirname(join(home, path)), { recursive: true });
  await writeFile(join(home, path), text);
};
const head = (name: string, about: string, body = "Do it well.") => `---\nname: ${name}\ndescription: ${about}\n---\n\n${body}\n`;

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "library-"));
  const repo = join(home, "kit");
  await put("kit/skills/maps/SKILL.md", head("city-maps", "Draws maps of a city"));
  await put("kit/skills/maps/scripts/draw.py", "print('map')\n");
  await put("kit/.claude/skills/maps/SKILL.md", head("city-maps", "A copy of the same"));
  await put("kit/skills/empty/SKILL.md", "No head at all\n");
  await put("kit/team/agents/tester.md", head("tester", "Looks for mistakes", "You are a tester."));
  await put("kit/team/agents/README.md", "# About\n");
  await put("kit/notes.md", "# Notes\n");
  await symlink("/etc/passwd", join(repo, "skills/maps/secret"));
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t.test", ...args], { stdio: "pipe" });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  for (const key of ["uploadpack.allowFilter", "uploadpack.allowAnySHA1InWant"]) git("config", key, "true");
  vi.stubEnv("HOME", home);
  // The address on GitHub leads to the folder above, so no test needs a network.
  vi.stubEnv("GIT_CONFIG_COUNT", "1");
  vi.stubEnv("GIT_CONFIG_KEY_0", `url.file://${repo}.insteadOf`);
  vi.stubEnv("GIT_CONFIG_VALUE_0", "https://github.com/me/kit.git");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const item = (name: string, places: string[], more: Partial<Item> = {}): Item => ({ id: name + places, kind: "skill", name, about: `About ${name}`, places, home: null, readers: [], from: null, ...more });
const board = { groups: [{ id: "w", name: "Работа", projects: ["shop"] }], loose: ["blog"] };

test("a project gets its own, its group's and everybody's, and the nearest of one name", () => {
  const all = [item("pdf", ["all"], { about: "wide" }), item("PDF", ["project:shop"], { about: "near" }), item("css", ["group:w"]), item("seo", ["project:blog"]), item("off", [])];
  expect(working(all, "shop", board).map((i) => i.about)).toEqual(["near", "About css"]);
  expect(working(all, "blog", board).map((i) => i.name)).toEqual(["seo", "pdf"]);
  // Moved to another group, a project takes what works there.
  expect(working(all, "blog", { groups: [{ id: "w", name: "Работа", projects: ["blog"] }], loose: ["shop"] }).map((i) => i.name)).toEqual(["seo", "css", "pdf"]);
  // What an agent reads by itself is not told to it twice.
  const lying = item("own", ["all"], { home: "all", readers: ["claude-code"] });
  expect(working([lying], "shop", board, "claude-code")).toEqual([]);
  expect(working([lying], "shop", board, "codex")).toEqual([lying]);
  expect(toggled(["group:w"], "all", true)).toEqual(["all"]);
  expect(toggled(["group:w", "project:blog"], "group:w", false)).toEqual(["project:blog"]);
});

test("a chat is told little even of a lot, and an agent is not told to hire", () => {
  const many = Array.from({ length: 200 }, (_, i) => [item(`skill-${i}`, ["all"], { about: "word ".repeat(200) }), item(`agent-${i}`, ["all"], { kind: "agent", about: "word ".repeat(200) })]).flat();
  const main = telling(many, true, "en")!;
  expect(main.length).toBeLessThan(16_000);
  expect(main).toContain("And 160 more");
  expect(main).toContain("bb workspace-ui agent NAME");
  expect(telling(many, false, "en")).not.toContain("bb workspace-ui agent NAME");
  expect(telling([], true, "ru")).toBeNull();
});

test("only an address on GitHub or in the catalogue is a link", () => {
  expect(parseLink("https://github.com/me/kit")).toEqual({ repo: "me/kit", ref: null, path: "", want: null });
  expect(parseLink(" github.com/me/kit.git ")).toMatchObject({ repo: "me/kit" });
  expect(parseLink("me/kit")).toMatchObject({ repo: "me/kit" });
  expect(parseLink("https://github.com/me/kit/tree/dev/skills/maps?x=1#y")).toMatchObject({ ref: "dev", path: "skills/maps" });
  expect(parseLink("https://github.com/me/kit/blob/main/skills/maps/SKILL.md")).toMatchObject({ ref: "main", path: "skills/maps" });
  expect(parseLink("https://www.skills.sh/me/kit/city-maps")).toMatchObject({ repo: "me/kit", want: "city-maps" });
  for (const bad of ["", "kit", "https://example.com/me/kit", "https://github.com.evil.test/me/kit", "ext::sh -c x/y", "--upload-pack=x/y", "me/..", "https://github.com/me/kit/tree/--x/a", "https://github.com/me/kit/tree/main/../../x", "file:///etc/passwd", "https://github.com/me/kit/pull/3"]) expect(parseLink(bad), bad).toBeNull();
});

test("the head of a file is read as people write it", () => {
  expect(readHead('---\nname: "a: b"\ndescription: >-\n  Two\n  lines # kept\nmodel: x\n---\nBody\n---\nmore')).toEqual({ name: "a: b", about: "Two lines", body: "Body\n---\nmore" });
  expect(readHead("---\r\nname: x\r\ndescription: Uses `code`\r\n  and more\r\n---\r\nBody")).toEqual({ name: "x", about: "Uses code and more", body: "Body" });
  expect(readHead("Just text")).toEqual({ name: "", about: "", body: "Just text" });
});

test("agents are told from other texts by where they lie", () => {
  expect(sort(["README.md", "design/ui.md", "docs/a.md", "skills/x/SKILL.md", "skills/x/more.md", ".hidden/y.md", "SKILL.md"])).toEqual({ skills: ["", "skills/x"], agents: ["design/ui.md"] });
  expect(sort(["guide.md", "p/agents/b.md", ".claude/agents/a.md", "agents/README.ru.md", "AGENTS.md"]).agents).toEqual(["p/agents/b.md", ".claude/agents/a.md"]);
});

test("a folder is copied without links and only while it is small", async () => {
  await copyTree(join(home, "kit/skills/maps"), join(home, "copy"));
  expect(existsSync(join(home, "copy/scripts/draw.py"))).toBe(true);
  expect(existsSync(join(home, "copy/secret"))).toBe(false);
  await mkdir(join(home, "crowd"));
  await Promise.all(Array.from({ length: 1001 }, (_, i) => writeFile(join(home, "crowd", `${i}`), "")));
  await expect(copyTree(join(home, "crowd"), join(home, "copy2"))).rejects.toThrow("too large");
});

const start = async () => {
  const { bb, harness } = createFakePluginHost({
    pluginId: "workspace-ui",
    sdk: {
      projects: { list: async () => [{ id: "shop", sources: [{ isDefault: true, path: join(home, "shop") }] }, { id: "blog", sources: [] }] },
      skills: {
        list: async ({ projectId }: any) => ({
          skills: [
            { name: "brand", description: "Our voice", scope: "provider-user", filePath: join(home, ".claude/skills/brand/SKILL.md"), providers: ["claude-code"] },
            { name: "copy", description: "x", scope: "provider-user", filePath: join(home, ".claude/skills/synced/copy/SKILL.md"), providers: ["claude-code"] },
            { name: "gone", description: "x", scope: "provider-user", filePath: join(home, ".claude/skills/.trash/1/gone/SKILL.md"), providers: ["acp-grok"] },
            { name: "guide", description: "x", scope: "plugin", filePath: "/p/SKILL.md", providers: [] },
            ...(projectId === "shop" ? [{ name: "stock", description: "Counts goods", scope: "bb-project", filePath: join(home, "shop/.bb/skills/stock/SKILL.md"), providers: [] }] : []),
          ],
        }),
        registry: { search: async ({ query }: any) => ({ skills: [{ id: "me/kit/city-maps", source: "me/kit", skillId: "city-maps", name: query ?? "popular", summary: null, installs: 7 }, { id: "x", source: "somewhere", skillId: "x", name: "x", summary: "", installs: 1 }] }), entries: async ({ registrySkillIds: [id] }: any) => ({ entries: [{ id, summary: "Draws maps\nof a city" }] }) },
      },
    } as any,
  });
  await plugin(bb);
  const rpc = (method: string, input: unknown = null) => harness.behavior.callRpc(method, input) as Promise<any>;
  await rpc("lang_set", "en");
  await rpc("board_set", { seen: { groups: [], loose: [] }, next: board });
  // What every chat is told about writing is another matter.
  const told = async (project: string, more: any = {}) => String(((await harness.behavior.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { parentThreadId: null }, origin: { kind: null }, project: { id: project }, ...more } as any))) as any).instructions).replace(WRITING.en, "").trim();
  return { bb, harness, rpc, told };
};

test("what is added for a group reaches its projects' chats and no others", async () => {
  await put(".claude/agents/reviewer.md", head("reviewer", "Reads changes"));
  await put(".claude/skills/brand/SKILL.md", head("brand", "Our voice"));
  await put("shop/.bb/skills/stock/SKILL.md", head("stock", "Counts goods"));
  await put("shop/.claude/agents/cashier.md", head("cashier", "Takes money"));
  const { harness, rpc, told } = await start();
  // Nothing installed here: not a word is added to any chat.
  expect(await told("shop")).toBe("");
  const found = await rpc("library");
  expect(found.plugins).toEqual([{ name: "guide", about: "x" }]);
  expect(found.items.map((i: Item) => [i.kind, i.name, i.home, i.readers]).sort()).toEqual([
    ["agent", "cashier", "project:shop", ["claude-code"]],
    ["agent", "reviewer", "all", ["claude-code"]],
    ["skill", "brand", "all", ["claude-code"]],
    ["skill", "stock", "project:shop", ["*"]],
  ]);
  expect(JSON.stringify(found)).not.toContain(home);

  expect(await rpc("library_find", { query: " maps " })).toEqual([{ link: "https://www.skills.sh/me/kit/city-maps", name: "maps", about: "Draws maps of a city", repo: "me/kit", installs: 7 }]);
  const seen = await rpc("library_look", { link: "https://github.com/me/kit", kind: "skill", query: "" });
  // One of two copies, and nothing that does not say what it is.
  expect(seen).toEqual({ repo: "me/kit", total: 1, other: 1, finds: [{ path: "skills/maps", kind: "skill", name: "city-maps", about: "Draws maps of a city" }] });
  const [maps] = await rpc("library_add", { link: "https://www.skills.sh/me/kit/city-maps", finds: [], places: ["group:w"] });
  expect(maps).toMatchObject({ name: "city-maps", places: ["group:w"], from: "me/kit/skills/maps", home: null });
  await rpc("library_add", { link: "me/kit", finds: [], places: ["project:blog"], all: { kind: "agent", query: "mistakes" } });

  expect(await told("shop")).toContain("- city-maps: Draws maps of a city");
  expect(await told("shop")).not.toContain("tester");
  expect(await told("blog")).toMatch(/- tester: Looks for mistakes$/);
  expect(await told("blog")).not.toContain("city-maps");
  expect(await told("blog", { thread: { parentThreadId: "thr_main" } })).toBe("");

  const cli = (args: string[], projectId?: string) => harness.behavior.runCli(args, { cwd: home, ...(projectId ? { projectId } : {}) } as any);
  const skill = (await cli(["skill", "city-maps"], "shop")).stdout!;
  const folder = /Folder of this skill: (.+)/.exec(skill)![1]!;
  expect(skill).toContain("Do it well.");
  expect(readFileSync(join(folder, "scripts/draw.py"), "utf8")).toContain("map");
  expect(existsSync(join(folder, "secret"))).toBe(false);
  expect((await cli(["agent", "Tester"], "blog")).stdout).toBe("You are a tester.\n");
  // What lies elsewhere on the computer is read by name too.
  expect((await cli(["agent", "cashier"], "shop")).stdout).toContain("Do it well.");
  expect((await cli(["library"], "blog")).stdout).toBe("agent tester: Looks for mistakes\n");
  expect((await cli(["skill", "nobody"])).exitCode).not.toBe(0);

  // Given further by its file, which stays where it is.
  const brand = found.items.find((i: Item) => i.name === "brand");
  await rpc("library_place", { id: brand.id, places: ["all"] });
  expect(await told("blog", { provider: { id: "codex" } })).toContain("- brand: Our voice");
  expect(await told("blog", { provider: { id: "claude-code" } })).not.toContain("brand");
  await rpc("library_remove", { id: brand.id });
  expect(existsSync(join(home, ".claude/skills/brand/SKILL.md"))).toBe(true);
  expect((await rpc("library")).items.find((i: Item) => i.name === "brand").places).toEqual([]);

  // Added again for another place, it stays one; without its group it waits.
  await rpc("library_add", { link: "me/kit", finds: [{ path: "skills/maps", kind: "skill" }], places: ["project:blog"] });
  expect((await rpc("library")).items.filter((i: Item) => i.name === "city-maps").map((i: Item) => i.places)).toEqual([["group:w", "project:blog"]]);
  await rpc("board_set", { seen: board, next: { groups: [], loose: ["shop", "blog"] } });
  expect((await rpc("library")).items.find((i: Item) => i.name === "city-maps").places).toEqual(["project:blog"]);
  await rpc("library_remove", { id: maps.id });
  expect(existsSync(folder)).toBe(false);
  await expect(rpc("library_look", { link: "https://example.com/a/b", kind: "skill", query: "" })).rejects.toThrow();
  await expect(rpc("library_place", { id: maps.id, places: ["everywhere"] })).rejects.toThrow();
  await harness.lifecycle.dispose();
}, 20_000);

test("a chat adds what it has made, for the place it was told", async () => {
  await put("made/recipes/SKILL.md", head("recipes", "Cooks soup"));
  await put("made/cook.md", head("cook", "Cooks all", "You are a cook."));
  await put("made/bare.md", "no head");
  const { harness, rpc } = await start();
  const add = async (...args: string[]) => (await harness.behavior.runCli(["add", ...args], { cwd: join(home, "made"), projectId: "shop" } as any)) as { exitCode: number; stdout?: string; stderr?: string };
  expect((await add("recipes", "--for", "group:работа")).stdout).toBe("Added the skill recipes\n");
  expect((await add(join(home, "made/cook.md"))).stdout).toBe("Added the agent cook\n");
  expect((await rpc("library")).items.filter((i: Item) => i.home === null).map((i: Item) => [i.name, i.places])).toEqual([["recipes", ["group:w"]], ["cook", ["project:shop"]]]);
  expect((await add("bare.md")).exitCode).not.toBe(0);
  const lost = await add("recipes", "--for", "group:none");
  expect(lost.exitCode).not.toBe(0);
  expect(lost.stderr).toContain("group:Работа");
  await harness.lifecycle.dispose();
});

const one = (i: number) => ({ id: `k${i}`, kind: "agent", name: `helper-${i}`, about: "Слово ".repeat(80), places: ["all"], home: null, readers: [], from: "me/big", path: null });
/** The collection over a store that can be made to fail, opened as often as wanted. */
function shelf(folder: string) {
  const values = new Map<string, unknown>();
  let broken = (_: string) => false;
  const kv = {
    get: async (key: string) => structuredClone(values.get(key)),
    set: async (key: string, value: unknown) => {
      if (broken(key)) throw new Error("disk full");
      if (Buffer.byteLength(JSON.stringify(value)) > 262_144) throw new Error("too big");
      values.set(key, structuredClone(value));
    },
    delete: async (key: string) => void values.delete(key),
  };
  const host = { storage: { kv, experimental_directory: () => folder }, realtime: { publish: () => undefined }, sdk: { projects: { list: async () => [] }, skills: { list: async () => ({ skills: [] }) } } };
  const open = async () => {
    const lib = createLibrary(host as any, () => ({ groups: [], loose: [] }), join(home, "nobody"));
    await lib.start();
    return lib;
  };
  const ids = async (lib?: Awaited<ReturnType<typeof open>>) => (await (lib ?? (await open())).list()).items.map((i) => i.id);
  return { values, open, ids, breakAt: (when: typeof broken) => void (broken = when) };
}

test("a collection bigger than one stored value is whole after a restart, and an odd record costs nothing", async () => {
  const { values, open, ids } = shelf(join(home, "big"));
  values.set("library", [...Array.from({ length: 200 }, (_, i) => one(i)), { id: "odd" }]);
  expect(await ids()).toHaveLength(200);
  values.set("library:a", Array.from({ length: 200 }, (_, i) => one(i)));
  values.set("library:b", Array.from({ length: 200 }, (_, i) => one(200 + i)));
  values.set("library", { parts: ["library:a", "library:b"] });
  const lib = await open();
  expect(await ids(lib)).toHaveLength(400);
  await lib.place("k8", ["project:shop"]);
  await lib.remove("k7");
  expect(new Set(await ids())).toEqual(new Set(Array.from({ length: 400 }, (_, i) => `k${i}`).filter((id) => id !== "k7")));
  // Old parts go, and a list that fits is one value again.
  expect([...values.keys()].sort()).toEqual(["library", ...(values.get("library") as { parts: string[] }).parts].sort());
  expect(values.has("library:a")).toBe(false);
  for (let i = 9; i < 300; i++) await lib.remove(`k${i}`);
  expect(await ids()).toHaveLength(108);
  expect([...values.keys()]).toEqual(["library"]);
});

test("a write that fails half way leaves the list as it was", async () => {
  const { values, open, ids, breakAt } = shelf(join(home, "half"));
  values.set("library:a", Array.from({ length: 200 }, (_, i) => one(i)));
  values.set("library:b", Array.from({ length: 200 }, (_, i) => one(200 + i)));
  values.set("library", { parts: ["library:a", "library:b"] });
  const [lib, before] = [await open(), await ids()];
  for (const fails of [() => { let n = 0; return (key: string) => key !== "library" && ++n === 2; }, () => (key: string) => key === "library"]) {
    breakAt(fails());
    await expect(lib.place("k0", ["project:shop"])).rejects.toThrow("disk full");
    expect([await ids(lib), await ids(), values.size]).toEqual([before, before, 3]);
  }
});

test("a part that cannot be read takes no others with it", async () => {
  const { values, open, ids } = shelf(join(home, "torn"));
  values.set("library:a", [one(1)]);
  values.set("library:b", { broken: true });
  values.set("library:c", [one(3)]);
  values.set("library", { parts: ["library:a", "library:b", "library:c"] });
  await (await open()).place("k1", ["project:shop"]);
  expect((await ids()).sort()).toEqual(["k1", "k3"]);
  expect(values.get("library:b")).toEqual({ broken: true });
});

test("what could not be removed still has its files", async () => {
  await put("sample.md", head("proof", "Tests things"));
  const { open, breakAt } = shelf(join(home, "gone"));
  const lib = await open();
  const { id } = await lib.addFile(join(home, "sample.md"), ["all"]);
  breakAt(() => true);
  await expect(lib.remove(id)).rejects.toThrow("disk full");
  expect(await (await open()).read("agent", "proof", "shop")).toMatchObject({ text: head("proof", "Tests things") });
  breakAt(() => false);
  await lib.remove(id);
  expect(existsSync(join(home, "gone/library", id))).toBe(false);
});
