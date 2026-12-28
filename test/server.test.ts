import { createFakePluginHost, makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { addGroup, type Board } from "../board";
import { WRITING } from "../telling";
import { expect, test, vi } from "vitest";
import { NEWS } from "../news";
import { RULES } from "../router";
import plugin, { type Fresh } from "../server";

async function start() {
  const alive = new Set<string>();
  const checks: string[] = [];
  const installed: any[] = [];
  const spawned: any[] = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: "workspace-ui",
    sdk: {
      plugins: {
        list: async () => ({ plugins: installed }),
        checkUpdates: async ({ pluginId }: any) => (checks.push(pluginId), []),
      },
      providers: {
        list: async () => [{ id: "codex", displayName: "Codex" }, { id: "claude-code", displayName: "Claude Code" }, { id: "down", displayName: "Down" }],
        models: async ({ providerId }: any) => {
          if (providerId === "down") throw new Error("no answer");
          const ids = providerId === "codex" ? ["gpt-6.3-astra", "gpt-5.6-luna"] : ["claude-opus-5-6"];
          return { models: ids.map((id) => ({ id, model: id, displayName: id, description: `about ${id}`, supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "high" }] })) };
        },
      },
      system: {
        usageLimits: async () => ({
          codex: { status: "ok", accountEmail: "me@secret.test", planLabel: "Pro", windows: [{ label: "Weekly", usedPercent: 93, resetsAt: null }] },
          "claude-code": { status: "expired", accountEmail: "me@secret.test" },
        }),
      },
      threads: {
        spawn: async (args: any) => {
          spawned.push(args);
          const id = `thr_${spawned.length}`;
          alive.add(id);
          return { id } as any;
        },
        list: async ({ threadIds }: any) => threadIds.filter((id: string) => alive.has(id)).map((id: string) => ({ id })),
        stop: async () => ({}) as any,
        delete: async ({ threadId }: any) => void alive.delete(threadId),
      },
    } as any,
  });
  await plugin(bb);
  await harness.behavior.callRpc("lang_set", "ru");
  const open = () => harness.behavior.callRpc("helper_open", null) as Promise<{ threadId: string }>;
  return { harness, alive, spawned, open, checks, installed };
}

test("the helper is one chat, and comes back after it is deleted", async () => {
  const { harness, alive, spawned, open } = await start();
  expect(await harness.behavior.callRpc("helper_get", null)).toEqual({ threadId: null });
  expect(await Promise.all([open(), open()])).toEqual([{ threadId: "thr_1" }, { threadId: "thr_1" }]);
  expect(spawned).toHaveLength(1);
  expect(spawned[0]).toMatchObject({ projectId: "proj_personal", pluginMetadata: { role: "helper" } });
  expect(await harness.behavior.callRpc("helper_get", null)).toEqual({ threadId: "thr_1" });
  alive.clear();
  expect(await open()).toEqual({ threadId: "thr_2" });
  await harness.lifecycle.dispose();
});

test("Onest is a real woff2 with both alphabets", async () => {
  const { harness } = await start();
  const font = (await harness.behavior.callRpc("font_get", null)) as Record<string, string>;
  for (const set of ["latin", "cyrillic"]) expect(atob(font[set]!).slice(0, 4)).toBe("wOF2");
  await harness.lifecycle.dispose();
});

test("a project keeps its colour when others come and go", async () => {
  const { harness } = await start();
  const pin = async (...projectIds: string[]) => (await harness.behavior.callRpc("looks_pin", { projectIds })) as Record<string, { color: number }>;
  const color = (looks: Record<string, { color: number }>) => Object.fromEntries(Object.entries(looks).map(([id, l]) => [id, l.color]));
  expect(color(await pin("a", "b", "me"))).toEqual({ a: 0, b: 1, me: 2 });
  expect(color(await pin("a", "b", "new", "me"))).toEqual({ a: 0, b: 1, me: 2, new: 3 });
  // A deleted project frees its colour, and the ninth shares one.
  expect((await pin("b", "x")).x!.color).toBe(0);
  const board = { groups: [{ id: "w", name: "Работа", projects: ["a"], look: { color: 8, emoji: "🍇" } }], loose: ["b"] };
  await harness.behavior.callRpc("board_set", { seen: { groups: [], loose: [] }, next: board });
  expect(await harness.behavior.callRpc("board_get", null)).toEqual(board);
  await harness.lifecycle.dispose();
});

test("a missing file is said to be missing", async () => {
  const { harness } = await start();
  expect(await harness.behavior.callRpc("file_reveal", { path: "/no/such/file.mp4", threadId: null, attachedTo: null })).toEqual({ ok: false });
  await harness.lifecycle.dispose();
});

test("the model menu shows what is allowed, its limits, and nothing about the account", async () => {
  const { harness } = await start();
  await harness.behavior.callRpc("router_set", { on: true, models: {} });
  const menu = async () => (await harness.behavior.runCli(["models"])).stdout;
  let out = await menu();
  // The short rule comes last, right where the choice is made.
  expect(out.trim().split("\n\n").at(-1)).toMatch(/^Как выбрать:[^]*Новая задача: новый агент/);
  expect(out).toContain("--provider codex --model gpt-6.3-astra --reasoning-level low|high");
  expect(out).toContain("93% — НЕ БРАТЬ");
  expect(out).toContain("Claude Code. Лимит: неизвестен");
  expect(out).not.toContain("gpt-5.6-luna");
  expect(out + JSON.stringify(await harness.behavior.callRpc("router_catalog", null))).not.toContain("secret");
  await harness.behavior.callRpc("router_set", { on: true, models: { "codex/gpt-5.6-luna": { on: true, use: "Мелочи" }, "codex/gpt-6.3-astra": { on: false } } });
  out = await menu();
  expect(out).toContain("GPT-5.6 Luna: Мелочи");
  expect(out).not.toContain("gpt-6.3-astra");
  await harness.behavior.callRpc("router_set", { on: false, models: {} });
  expect(await menu()).not.toContain("--model");
  await harness.lifecycle.dispose();
});

test("agents of the last week are counted by model", async () => {
  const now = Date.now();
  const rows = [["a", "codex", 1], ["b", "codex", 2], ["c", "claude-code", 3], ["old", "codex", 9], ["mute", "codex", 1]].map(([id, providerId, days]) => ({ id, providerId, createdAt: now - (days as number) * 86_400_000 }));
  const { bb, harness } = createFakePluginHost({
    pluginId: "workspace-ui",
    sdk: { threads: {
      list: async ({ archived, hasParent }: any) => (hasParent ? rows.filter((r) => (r.id === "b") === archived) : []),
      defaultExecutionOptions: async ({ threadId }: any) => {
        if (threadId === "mute") throw new Error("no answer");
        return { model: threadId === "c" ? "claude-opus-5-6" : "gpt-6.3-astra" };
      },
    } } as any,
  });
  await plugin(bb);
  expect(await harness.behavior.callRpc("router_used", null)).toEqual({ "codex/gpt-6.3-astra": 2, "claude-code/claude-opus-5-6": 1 });
  expect(await harness.behavior.callRpc("crew_models", { threadIds: ["a", "mute", "c"] })).toEqual({ a: "gpt-6.3-astra", c: "claude-opus-5-6" });
  await harness.lifecycle.dispose();
});

test("only main chats get the model rules, and only while they are on", async () => {
  const { harness } = await start();
  const rules = async (over: any = {}) => (await harness.behavior.resolveAgentConfiguration(makePluginAgentConfigurationContext(over)) as any).instructions ?? null;
  const main = { thread: { parentThreadId: null }, origin: { kind: null } };
  // Off until the user asks for it. Where to put the answer is told to every chat.
  expect(await rules(main)).toBe(WRITING.ru);
  await harness.behavior.callRpc("router_set", { on: true, models: {} });
  expect(await rules(main)).toContain(RULES.ru);
  expect(await rules({ ...main, thread: { parentThreadId: "thr_main" } })).toBe(WRITING.ru);
  expect(await rules({ ...main, origin: { kind: "fork" } })).toBe(WRITING.ru);
  const helper = await rules({ ...main, pluginMetadata: { role: "helper" } });
  expect(helper).toBeTruthy();
  expect(helper).not.toContain(RULES.ru);
  await harness.behavior.callRpc("router_set", { on: false, models: {} });
  expect(await rules(main)).toBe(WRITING.ru);
  await harness.lifecycle.dispose();
});

test("prompts follow the language of the window, and it is remembered", async () => {
  const { harness, spawned, open } = await start();
  await open();
  expect(spawned[0]).toMatchObject({ title: "Помощник", prompt: expect.stringContaining("Посмотри мои проекты") });
  await harness.lifecycle.dispose();
  const other = await start();
  await other.harness.behavior.callRpc("lang_set", "en");
  await other.open();
  expect(other.spawned[0]).toMatchObject({ title: "Assistant", prompt: expect.stringContaining("Look at my projects") });
  await expect(other.harness.behavior.callRpc("lang_set", "not a language")).rejects.toThrow();
  await other.harness.lifecycle.dispose();
});

test("the window learns each agent's task, steps and plan, and one lost agent spoils nothing", async () => {
  const asked: any[] = [];
  let busy = 0;
  let most = 0;
  const { bb, harness } = createFakePluginHost({
    pluginId: "workspace-ui",
    sdk: {
      threads: {
        events: {
          list: async (args: any) => {
            asked.push(args);
            most = Math.max(most, ++busy);
            await new Promise((done) => setTimeout(done, 1));
            busy--;
            if (args.threadId === "gone") throw new Error("no such thread");
            if (args.order === "asc") return args.threadId === "mute" ? [] : [{ type: "client/turn/requested", createdAt: 1, data: { input: [{ type: "text", text: " Ты тестировщик. " }, { type: "image" }] } }];
            return [{ type: "item/started", createdAt: 5, data: { item: { id: "i", type: "fileRead", path: "/x/cart.ts" } } }];
          },
        },
        experimental_headState: async ({ threadId }: any) => {
          if (threadId === "plain") throw new Error("no head");
          return { pendingTodos: { items: [{ text: "one", status: "completed" }, { text: "two", status: "in_progress" }, { text: "three", status: "pending" }] } };
        },
      },
    } as any,
  });
  await plugin(bb);
  const call = (name: string, input: unknown) => harness.behavior.callRpc(name, input);
  expect(await call("crew_tasks", { threadIds: ["a", "mute", "gone", "a"] })).toEqual({ a: "Ты тестировщик.", mute: "" });
  const steps = [{ id: "i", kind: "read", what: "cart.ts", at: 5, live: true }];
  expect(await call("crew_pulse", { threadIds: ["a", "plain", "gone"], events: 30 })).toEqual({ a: { steps, todos: { done: 1, total: 3, now: "two" } }, plain: { steps, todos: null } });
  // bb is asked by a few at a time, however many agents there are.
  await call("crew_tasks", { threadIds: Array.from({ length: 100 }, (_, i) => `t${i}`) });
  expect(most).toBeLessThanOrEqual(6);
  await expect(call("crew_pulse", { threadIds: Array.from({ length: 61 }, (_, i) => `t${i}`), events: 30 })).rejects.toThrow();
  await harness.lifecycle.dispose();
});

test("the user's word on who an agent is stays, and can be taken back", async () => {
  const { harness } = await start();
  const call = (name: string, input: unknown) => harness.behavior.callRpc(name, input);
  expect(await call("roles_get", null)).toEqual({});
  await Promise.all([call("roles_set", { threadId: "a", role: "tester" }), call("roles_set", { threadId: "b", role: "writer" })]);
  expect(await call("roles_get", null)).toEqual({ a: "tester", b: "writer" });
  expect(await call("roles_set", { threadId: "a", role: null })).toEqual({ b: "writer" });
  await expect(call("roles_set", { threadId: "a", role: "king" })).rejects.toThrow();
  await harness.lifecycle.dispose();
});

test("a star is asked for after three days, a week after each delay, and never a fourth time", async () => {
  vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
  try {
    const { harness } = await start();
    const due = async () => ((await harness.behavior.callRpc("star_get", null)) as { due: boolean }).due;
    const wait = (days: number) => vi.setSystemTime(Date.now() + days * 86_400_000 + 1);
    expect(await due()).toBe(false);
    wait(3);
    expect(await due()).toBe(true);
    for (const again of [true, true, false]) {
      await harness.behavior.callRpc("star_set", "later");
      expect(await due()).toBe(false);
      wait(7);
      expect(await due()).toBe(again);
    }
  } finally {
    vi.useRealTimers();
  }
});

test("a language that is not shipped is made by the smallest model, in hidden chats that go away", async () => {
  const { harness, alive, spawned } = await start();
  const state = () => harness.behavior.callRpc("words_state", { lang: "nl" }) as Promise<any>;
  const before = await state();
  expect(before).toMatchObject({ made: [], making: null, worker: "GPT-5.6 Luna" });
  expect(before.left).toBeGreaterThan(5000);
  await harness.behavior.callRpc("words_make", { lang: "nl" });
  let answered = 0;
  for (let i = 0; i < 400 && (await state()).making; i++) {
    for (; answered < spawned.length; answered++) {
      const rows = (spawned[answered].prompt as string).split("\n").filter((row) => /^\d+\t/.test(row));
      // The first helper fails, and its portion is asked for again.
      const text = answered === 0 ? "Not logged in" : rows.map((row) => row.replace("\t", "\tnl ")).join("\n");
      const { errors } = await harness.behavior.emitThreadEvent("thread.idle", { thread: { id: `thr_${answered + 1}` }, lastAssistantText: text } as any);
      expect(errors).toEqual([]);
    }
    await new Promise((done) => setTimeout(done, 1));
  }
  expect(spawned[0]).toMatchObject({ visibility: "hidden", providerId: "codex", model: "gpt-5.6-luna", pluginMetadata: { role: "translator" } });
  expect(await state()).toMatchObject({ made: ["nl"], left: 0, making: null });
  expect(alive.size).toBe(0);
  const book = (await (await harness.behavior.fetchHttp("GET", "/words?lang=nl")).json()) as any;
  expect(book.bb["Settings"]).toBe("nl Settings");
  expect(book.own["Results"]).toBe("nl Results");
  await harness.lifecycle.dispose();
});

test("a new version is told of when bb finds it, and what it brought is told once", async () => {
  vi.useFakeTimers({ now: 1_000 * 86_400_000, toFake: ["Date"] });
  try {
    const { harness, checks, installed } = await start();
    const get = () => harness.behavior.callRpc("update_get", null) as Promise<Fresh>;
    // Somebody new has nothing to compare with.
    const quiet = { to: null, news: false, needs: null, fixed: null, lost: false };
    expect(await get()).toEqual({ ...quiet, version: NEWS.version, at: null });
    installed.push({ id: "workspace-ui", version: "1.1.0", updateState: { outcome: "current", lastCheckAt: Date.now() } });
    expect(await get()).toEqual({ ...quiet, version: "1.1.0", at: Date.now() });
    expect(checks).toEqual([]);
    // Somebody works all day with bb open: it is looked for every half an hour.
    vi.setSystemTime(Date.now() + 31 * 60_000);
    await get();
    await get();
    expect(checks.splice(0)).toEqual(["workspace-ui"]);
    installed[0].updateState = { outcome: "update-available", availableVersion: "f7636e29da40", availableLabel: "9.0.0", lastCheckAt: Date.now() - 86_400_000 };
    expect((await get()).to).toBe("9.0.0");
    vi.setSystemTime(Date.now() + 86_400_000);
    await get();
    expect(checks).toEqual(["workspace-ui"]);
    // A copy from a folder has nowhere to take updates from.
    installed[0].updateState = { outcome: "pinned" };
    installed[0].source = "path:/somewhere";
    vi.setSystemTime(Date.now() + 5 * 86_400_000);
    expect(await get()).toMatchObject({ to: null, fixed: "folder" });
    installed[0].source = "git:https://plugins.test/one.git@v1.1.0";
    expect((await get()).fixed).toBe("version");
    expect(checks).toHaveLength(1);
    // Asked by hand, it looks at once and says what stands in the way.
    installed[0].updateState = { outcome: "incompatible", blockedLabel: "9.1.0", lastCheckAt: Date.now() };
    expect(await harness.behavior.callRpc("update_look", null)).toMatchObject({ to: null, needs: "9.1.0", lost: false });
    installed[0].updateState = { outcome: "unavailable", lastCheckAt: Date.now() };
    expect(await harness.behavior.callRpc("update_look", null)).toMatchObject({ to: null, needs: null, lost: true });
    expect(checks).toHaveLength(3);
    await harness.lifecycle.dispose();
  } finally {
    vi.useRealTimers();
  }
});

test("a plugin installed by a bare link says the number of the version, not the hash of a commit", async () => {
  const { harness, installed } = await start();
  const get = () => harness.behavior.callRpc("update_get", null) as Promise<Fresh>;
  const asked: string[] = [];
  let answer = () => Response.json({ version: "1.4.0" });
  vi.stubGlobal("fetch", async (url: string) => (asked.push(url), answer()));
  const offer = (commit: string, source = "git:https://github.com/some/plugin.git") => {
    installed[0] = { id: "workspace-ui", version: "1.3.0", source, updateState: { outcome: "update-available", availableVersion: commit, availableLabel: commit.slice(0, 7), lastCheckAt: Date.now() } };
  };
  try {
    offer("d72c5423f5047f77e673c38262861c11d63b21b7");
    expect((await get()).to).toBe("1.4.0");
    expect((await get()).to).toBe("1.4.0");
    expect(asked).toEqual(["https://raw.githubusercontent.com/some/plugin/d72c5423f5047f77e673c38262861c11d63b21b7/package.json"]);
    // A commit that is no new version is nobody's business.
    answer = () => Response.json({ version: "1.3.0" });
    offer("aaaaaaa3f5047f77e673c38262861c11d63b21b7");
    expect((await get()).to).toBeNull();
    // No answer, or a strange one: bb's own name stays, and the window leaves it out.
    for (const [i, bad] of [() => new Response("", { status: 404 }), () => Response.json({ version: "<b>1</b>" }), () => { throw new Error("offline"); }].entries()) {
      answer = bad;
      offer(`bbbbbb${i}3f5047f77e673c38262861c11d63b21b7`);
      expect((await get()).to).toBe(`bbbbbb${i}`);
    }
    // Only GitHub is asked, and once.
    const before = asked.length;
    await get();
    offer("ccccccc3f5047f77e673c38262861c11d63b21b7", "git:https://plugins.test/one.git");
    expect((await get()).to).toBe("ccccccc");
    expect(asked).toHaveLength(before);
  } finally {
    vi.unstubAllGlobals();
    await harness.lifecycle.dispose();
  }
});

test("those who had an older version hear the news, and are asked for a star another day", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "workspace-ui", sdk: { plugins: { list: async () => ({ plugins: [] }) } } as any });
  await bb.storage.kv.set("looks", { proj_a: { color: 1 } });
  await plugin(bb);
  const call = (name: string) => harness.behavior.callRpc(name, null) as Promise<any>;
  expect((await call("update_get")).news).toBe(true);
  expect((await call("star_get")).due).toBe(true);
  await call("news_seen");
  expect((await call("update_get")).news).toBe(false);
  expect((await call("star_get")).due).toBe(false);
  await harness.lifecycle.dispose();
});

test("one odd record does not cost the user the other colours, names and groups", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "workspace-ui", sdk: { projects: { list: async () => [] }, skills: { list: async () => ({ skills: [] }) } } as any });
  const shop = { color: 3, emoji: "🛒", name: "Магазин" };
  await bb.storage.kv.set("looks", { shop, odd: { color: 4, emoji: "слишком длинный значок" }, worse: 7 });
  await bb.storage.kv.set("board", { groups: [{ id: "w", name: "Работа", projects: ["shop", 5] }, { id: "x", name: "Д".repeat(80), projects: ["odd"] }, "?"], loose: ["worse"] });
  await plugin(bb);
  expect(await harness.behavior.callRpc("looks_get", null)).toEqual({ shop, odd: { color: 4 }, worse: {} });
  await harness.behavior.callRpc("looks_set", { projectId: "new", look: { color: 1 } });
  expect(await bb.storage.kv.get("looks")).toMatchObject({ shop, new: { color: 1 } });
  expect(await harness.behavior.callRpc("board_get", null)).toEqual({ groups: [{ id: "w", name: "Работа", projects: ["shop"] }, { id: "x", name: "Д".repeat(60), projects: ["odd"] }], loose: ["worse"] });
  await harness.lifecycle.dispose();
});

test("two windows together do not go over the limit, and nothing is lost by it", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "workspace-ui" });
  const full: Board = { groups: Array.from({ length: 99 }, (_, i) => ({ id: `g${i}`, name: `Г${i}`, projects: [] })), loose: ["shop"] };
  await bb.storage.kv.set("board", full);
  await plugin(bb);
  const set = (id: string) => harness.behavior.callRpc("board_set", { seen: full, next: addGroup(full, id, id) });
  await set("one");
  await expect(set("two")).rejects.toThrow("too many");
  expect(((await harness.behavior.callRpc("board_get", null)) as Board).groups).toHaveLength(100);
  await harness.lifecycle.dispose();
});
