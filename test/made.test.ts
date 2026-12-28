import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { afterAll, beforeAll, expect, test } from "vitest";
import { mentions } from "../finds";
import { createResults, filesIn, isOwn, paper, spots } from "../made";

const paths = (text: string) => mentions(text).map((m) => m.path);

test("an answer names its files as links, pictures, players and paths", () => {
  expect(paths("Готово: [Итог](/tmp/a/final.mp4), ![Обложка](<out/cover 2.png>), `reports/plan.pdf`")).toEqual(["/tmp/a/final.mp4", "out/cover 2.png", "reports/plan.pdf"]);
  expect(mentions('::video{file="clip.mp4" title="Ролик 18"}\n::inline-vis{source="thread-storage" file="reports/team.html"}')).toEqual([
    { path: "clip.mp4", kind: "video", label: "Ролик 18", stored: false },
    { path: "reports/team.html", kind: "page", label: "", stored: true },
  ]);
  expect(paths("[отчёт](file:///tmp/%D0%BE%D1%82%D1%87%D1%91%D1%82.md#L12)")).toEqual(["/tmp/отчёт.md"]);
});

test("addresses, code, commands and files named in passing are no results", () => {
  expect(paths("[сайт](https://example.com/a.png) и `README.md`, `index.html`")).toEqual([]);
  expect(paths("```sh\n[a](b.png)\n`c.png`\n```\nтекст")).toEqual([]);
  expect(paths("`ffmpeg -i in.mp4 out.mp4` и `*.png`")).toEqual([]);
});

test("words that say only \"open\" leave a file its own name", () => {
  expect(mentions("[Открыть](a.png) [a.png](a.png) [**Обложка канала**](a.png)").map((m) => m.label)).toEqual(["", "", "Обложка канала"]);
});

test("a relative name never leaves the chat's folders", () => {
  const home = { created: 0, workspace: "/work", storage: "/data/thr" };
  const at = (path: string, stored = false) => spots({ path, kind: "image", label: "", stored }, home);
  expect(at("a/b.png")).toEqual(["/work/a/b.png", "/data/thr/a/b.png"]);
  expect(at("a.png", true)).toEqual(["/data/thr/a.png"]);
  expect(at("../../etc/a.png")).toEqual([]);
  expect(at("~/a.png")).toEqual([join(homedir(), "a.png")]);
});

let root = "";
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "ws-made-"));
  await mkdir(join(root, "work/Attachments"), { recursive: true });
  for (const name of ["one.png", "two.mp4", "old.png", "Attachments/mine.png", "page.html"]) await writeFile(join(root, "work", name), `<b>${name}</b>`);
  await utimes(join(root, "work/old.png"), new Date(1000), new Date(1000));
});
afterAll(() => rm(root, { recursive: true, force: true }));

async function start(small: any = async () => null) {
  const said: Record<string, { seq: number; text: string }[]> = {
    main: [{ seq: 5, text: "Смотрите: [Обложка](one.png), [ваш](Attachments/mine.png), [старый](old.png), [нет такого](gone.png)" }],
    helper: [{ seq: 2, text: "Сделал `two.mp4` и `one.png`" }],
  };
  const asked: any[] = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: "workspace-ui",
    sdk: {
      threads: {
        list: async ({ threadIds, archived }: any) => (archived ? [] : threadIds).map((id: string) => ({ id, createdAt: Date.now() - 3_600_000, environmentPath: join(root, "work") })),
        events: {
          list: async (ask: any) => {
            asked.push(ask);
            return said[ask.threadId]!.filter((e) => e.seq > (ask.afterSeq ?? 0)).map((e) => ({ seq: e.seq, createdAt: 1000 * e.seq, data: { item: { type: "agentMessage", text: e.text } } }));
          },
        },
      },
    } as any,
  });
  const results = createResults(bb, small);
  const get = (query: string, init?: RequestInit) => harness.behavior.fetchHttp("GET", `/result?${query}`, init);
  return { results, said, asked, get };
}

test("finds what the chats made, and leaves out what was given, old or gone", async () => {
  const { results } = await start();
  const files = await results.find(["main", "helper"]);
  expect(files.map((f) => f.name).sort()).toEqual(["one.png", "two.mp4"]);
  // The agent named the picture first, so it made it; the main chat gave it its words.
  expect(files.find((f) => f.name === "one.png")).toMatchObject({ kind: "image", label: "Обложка", threads: ["helper", "main"] });
});

test("a chat is read once, and then only its new answers", async () => {
  const { results, said, asked } = await start();
  await results.find(["main"]);
  said.main!.push({ seq: 9, text: "[Ролик](two.mp4)" });
  expect((await results.find(["main"])).map((f) => f.name).sort()).toEqual(["one.png", "two.mp4"]);
  expect(asked.map((a) => a.afterSeq)).toEqual([undefined, 5]);
});

test("only found files are given out, and never as a page of bb", async () => {
  const { results, said, get } = await start();
  said.main!.push({ seq: 9, text: "[Страница](page.html)" });
  expect((await get("id=nothing")).status).toBe(404);
  const files = await results.find(["main"]);
  const id = (name: string) => files.find((f) => f.name === name)!.id;
  const picture = await get(`id=${id("one.png")}`);
  expect([picture.status, picture.headers.get("content-type"), picture.headers.get("x-content-type-options"), picture.headers.get("content-disposition")]).toEqual([200, "image/png", "nosniff", null]);
  expect(await picture.text()).toBe("<b>one.png</b>");
  const page = await get(`id=${id("page.html")}`);
  expect(page.headers.get("content-type")).toBe("application/octet-stream");
  expect(page.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(page.headers.get("content-security-policy")).toMatch(/^sandbox/);
  expect((await get(`id=${id("one.png")}&save=1`)).headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''one.png");
  expect((await get(`id=${encodeURIComponent(join(root, "work/old.png"))}`)).status).toBe(404);
});

test("a player may ask for a part of a film", async () => {
  const { results, get } = await start();
  const film = (await results.find(["helper"])).find((f) => f.name === "two.mp4")!;
  const part = async (range: string) => {
    const r = await get(`id=${film.id}`, { headers: { range } });
    return [r.status, r.headers.get("content-range"), await r.text()];
  };
  expect(await part("bytes=3-5")).toEqual([206, "bytes 3-5/14", "two"]);
  expect(await part("bytes=-4")).toEqual([206, "bytes 10-13/14", "</b>"]);
  expect((await part("bytes=99-"))[0]).toBe(416);
});

test("without a small picture an image is shown itself, and a film is not", async () => {
  const { results, get } = await start();
  const files = await results.find(["helper"]);
  const small = async (name: string) => (await get(`id=${files.find((f) => f.name === name)!.id}&small=1`)).status;
  expect([await small("one.png"), await small("two.mp4")]).toEqual([200, 404]);
});

test("a text is drawn as a sheet, with its marks taken off and nothing of it alive", () => {
  const drawn = paper("# План <script>\n\n- **Первое** [дело](a.md)\n");
  expect(drawn).toContain('font-weight="700">План &lt;script&gt;</text>');
  expect(drawn).toContain("• Первое дело");
  expect(drawn).not.toContain("<script>");
});

test("a file elsewhere on the computer is taken when it is given or worked on, not when it is only named", () => {
  const home = { created: 0, workspace: "/work", storage: "/data/thr" };
  const own = (text: string, command = "") => mentions(text).map((m) => isOwn(m, m.path, home, new Set(filesIn(command, "/work"))));
  expect(own("Нашёл у вас `/Users/me/scan.pdf`, не трогал")).toEqual([false]);
  expect(own("[Отчёт](/Users/me/report.pdf), `/work/a.pdf`")).toEqual([true, true]);
  expect(own("Сохранил в `/Users/me/Мой отчёт.pdf`", 'python3 make.py --out "/Users/me/Мой отчёт.pdf"')).toEqual([true]);
});

test("a chat at rest is not asked about again", async () => {
  let asked = 0;
  const chat = { id: "main", createdAt: 1, environmentPath: root, status: "idle", statusChangedAt: 1000, updatedAt: 1000, latestAttentionAt: 1000 };
  const { bb } = createFakePluginHost({ pluginId: "workspace-ui", sdk: { threads: { list: async ({ archived }: any) => (archived ? [] : [chat]), events: { list: async () => (asked++, []) } } } as any });
  const { find } = createResults(bb, async () => null);
  for (let i = 0; i < 3; i++) await find(["main"]);
  expect(asked).toBe(1);
  chat.updatedAt = 2000;
  await find(["main"]);
  expect(asked).toBe(2);
  // One that works is read each time.
  chat.status = "active";
  for (let i = 0; i < 2; i++) await find(["main"]);
  expect(asked).toBe(4);
});

test("a command tells which files it was about, wherever it stood and however it was wrapped", () => {
  expect(filesIn("cp a\\ b.png '/x/c d.mp4' && ls > list.txt; open=/y/e.pdf", "/w")).toEqual(["/w/a b.png", "/x/c d.mp4", "/y/e.pdf"]);
  expect(filesIn("cd out && cp a.pdf ../b.pdf", "/w")).toEqual(["/w/out/a.pdf", "/w/b.pdf"]);
  expect(filesIn("cd /x\nzip a.zip ~/b.png", null)).toEqual(["/x/a.zip", join(homedir(), "b.png")]);
  // Where the folder is not known, the name is all there is.
  expect(filesIn('cd "$OUT" && cp a.pdf "$HOME/b.pdf"', "/w")).toEqual(["a.pdf", "b.pdf"]);
  expect(filesIn("make a.pdf", null)).toEqual(["a.pdf"]);
  expect(filesIn(`/bin/zsh -lc 'cp a.pdf "/private/tmp/x/b.pdf" && echo done'`, "/w")).toEqual(["/w/a.pdf", "/tmp/x/b.pdf"]);
  expect(filesIn('/bin/zsh -lc "cp \\"c d.pdf\\" e.pdf"', "/w")).toEqual(["/w/c d.pdf", "/w/e.pdf"]);
});

test("only work on the very file, allowed and by the same team, makes it a result", async () => {
  const file = join(root, "elsewhere.pdf");
  await writeFile(file, "x");
  const note = { type: "agentMessage", text: `Файл \`${file}\`.` };
  const did = (command: string, more = {}) => ({ type: "commandExecution", cwd: join(root, "work"), approvalStatus: null, command, ...more });
  const find = async (chats: Record<string, unknown[]>, parents: Record<string, string> = {}) => {
    const threads = {
      list: async ({ archived, threadIds }: any) => (archived ? [] : threadIds.map((id: string) => ({ id, createdAt: 1, parentThreadId: parents[id] ?? null, environmentPath: join(root, "work") }))),
      events: { list: async ({ threadId }: any) => chats[threadId]!.map((item, i) => ({ seq: i + 1, createdAt: i, data: { item } })) },
    };
    const { bb } = createFakePluginHost({ pluginId: "workspace-ui", sdk: { threads } } as any);
    return (await createResults(bb, async () => null).find(Object.keys(chats))).map((f) => f.path);
  };
  // Another file of the same name, and a command the user has not allowed.
  expect(await find({ a: [did("cp draft.pdf elsewhere.pdf"), note] })).toEqual([]);
  expect(await find({ a: [did(`open ${file}`, { approvalStatus: "denied" }), note] })).toEqual([]);
  // The work of a stranger, and of the chat's own agent.
  expect(await find({ a: [note], b: [did(`cp draft.pdf ${file}`)] })).toEqual([]);
  expect(await find({ a: [note], b: [did(`cp draft.pdf ${file}`)] }, { b: "a" })).toEqual([file]);
  expect(await find({ a: [{ type: "fileChange", approvalStatus: null, changes: [{ kind: "update", path: "/x/draft.pdf", movePath: file }] }, note] })).toEqual([file]);
});
