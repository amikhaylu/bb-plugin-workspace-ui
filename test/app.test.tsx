// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { setPick } from "../follow";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { arrange, EMPTY, moveGroup, moveProject, removeGroup, step, type Board } from "../board";
import { COLORS } from "../colors";
import { keepProjectNames } from "../labels";
import { modelName } from "../models";
import { beginProject, chatProject, newestProject, noteWritten, useNewChatHere, usePickNewProject } from "../newproject";
import { groupTabs, isSpent, leave, MAX_TABS, neighbour, STAYS, visit, type Tab } from "../tabs";
import type { Thread } from "../model";

const thread = (id: string, title: string, more: Partial<Thread> = {}): Thread =>
  ({
    id, projectId: "p1", title, titleFallback: null, displayTitle: title, parentThreadId: null,
    lifecycleOwnerThreadId: null, parentNotifications: "auto", sourceThreadId: null, sectionId: null,
    originKind: null, originPluginId: null, providerId: "claude-code", status: "idle", runtimeStatus: "idle",
    queuedWork: "none", hasPendingInteraction: false,
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "none", indicatorLabel: null, isUnread: false, isPinned: false, pinnedAt: null, pinSortKey: null,
    isArchived: false, archivedAt: null, href: `/threads/${id}`, isHidden: false,
    environment: { id: "e1", name: null, branchName: "draft", path: "/x", isWorktree: false, providerId: null, workspaceDisplayKind: null },
    experimental_workEnvironmentIds: [], host: null, createdAt: Date.now() - 6e5, updatedAt: 0, lastReadAt: null,
    latestAttentionAt: Date.now() - 6e5, experimental_statusChangedAt: 0, ...more,
  }) as Thread;

const projects = [
  { id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" },
  { id: "p2", name: "beta", isPersonal: false, href: "", settingsHref: "" },
];

async function show(threads: Thread[], activeThreadId: string | null = null, helperId: string | null = null, list = projects, board: Board = EMPTY, saved: Board[] = []) {
  const app = await loadPluginApp(() => import("../app"));
  const scroller = document.createElement("div");
  scroller.scrollTo = vi.fn() as never;
  return renderSlot(
    app.threadLists[0]!,
    { activeThreadId, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: scroller },
    {
      sidebarThreads: { status: "ready", threads, projects: list, sections: [] },
      rpc: {
        looks_get: () => ({}),
        looks_pin: () => ({}),
        board_get: () => board,
        board_set: ({ next }: { next: Board }) => (saved.push(next), next),
        helper_get: () => ({ threadId: helperId }),
        helper_open: () => ({ threadId: "help" }),
        font_get: () => ({ latin: "", cyrillic: "" }),
        looks_set: ({ projectId, look }: any) => ({ [projectId]: look }),
        status: ({ keys }: any) =>
          Object.fromEntries(keys.map((k: string) => [k, { outcome: "available", workspace: { workingTree: { fileCount: 14 }, branch: { currentBranch: "draft", defaultBranch: "main" }, mergeBase: { aheadCount: 0 } } }])),
      } as any,
    },
  );
}

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  localStorage.setItem("bb-plugin-workspace-ui:help", "false");
});
afterEach(cleanup);
/** Opens the three dots with this name and takes one line under them. */
const choose = (ui: { getByRole: any }, menu: string | RegExp, words: string) => {
  fireEvent.click(ui.getByRole("button", { name: menu }));
  fireEvent.click(ui.getByRole("menuitem", { name: words }));
};
const LIST = "Группы, вид и подсказки";
const only = (ui: { getByRole: any }, name: string) => choose(ui, `Действия: ${name}`, "Показать только этот проект");
const rows = (el: HTMLElement) =>
  [...el.querySelectorAll("[data-sidebar-thread-id]")].map((n) => n.getAttribute("data-sidebar-thread-id"));
const agent = (id: string, more: Partial<Thread> = {}) => thread(id, `Agent ${id}`, { parentThreadId: "main", ...more });

test("finished agents fold away and never ask for the user", async () => {
  const ui = await show([thread("main", "Main"), agent("a", { indicator: "unread-success", isUnread: true }), agent("b")]);
  expect(rows(ui.container)).toEqual(["main"]);
  expect(ui.queryByText("Ждёт вас")).toBeNull();
  // The agent's answer nobody has seen is news of its chat, not a question.
  ui.getByText("Новые ответы");
  fireEvent.click(ui.getByRole("button", { name: "Новое у агентов: 1" }));
  expect(rows(ui.container)).toHaveLength(3);
  expect(ui.getByText("Вся команда").closest("button")!.title).toMatch(/Писать им не нужно/);
});

test("from outside a chat only counts its agents, inside it those at work show", async () => {
  const threads = [thread("main", "Main"), agent("a", { status: "active" }), agent("b"), thread("other", "Other")];
  const ui = await show(threads, "other");
  expect(new Set(rows(ui.container))).toEqual(new Set(["main", "other"]));
  ui.getByText("Ждёт своих агентов");
  expect(ui.getByText("1 в работе").title).toBe("Агентов в работе: 1, всего: 2");
  // A look inside without opening the chat.
  fireEvent.click(ui.getByText("1 агент работает"));
  expect(rows(ui.container)).toHaveLength(4);
  ui.unmount();
  for (const active of ["main", "a"]) {
    const inside = await show(threads, active);
    expect(new Set(rows(inside.container))).toEqual(new Set(["main", "a", "other"]));
    inside.getByText("1 в работе");
    inside.unmount();
  }
  // An agent the user has opened stays in sight though it is finished.
  expect(new Set(rows((await show(threads, "b")).container))).toEqual(new Set(["main", "a", "b", "other"]));
});

test("a hundred working agents do not bury the projects, and one that asks is never cut", async () => {
  const crowd = Array.from({ length: 100 }, (_, i) => agent(`a${i}`, { status: "active", latestAttentionAt: i }));
  const outside = await show([thread("main", "Main"), ...crowd]);
  expect(rows(outside.container)).toEqual(["main"]);
  outside.getByText("100 в работе");
  outside.unmount();
  const ui = await show([thread("main", "Main"), ...crowd], "main");
  expect(rows(ui.container)).toHaveLength(9);
  fireEvent.click(ui.getByText("Ещё 92, вся команда"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toMatch(/agents.*main/);
  ui.unmount();
  const asks = await show([thread("main", "Main"), ...crowd.map((t, i) => (i < 10 ? { ...t, status: "idle" as const, hasPendingInteraction: true } : t))], "a50");
  expect(new Set(rows(asks.container))).toEqual(new Set(["main", "a50", ...crowd.slice(0, 10).map((t) => t.id)]));
});

test("an agent's question reaches the user", async () => {
  const ui = await show([thread("main", "Main"), agent("a", { hasPendingInteraction: true })]);
  ui.getByText("Ждёт вас");
  ui.getByText("Вопрос у агента: 1");
});

test("every thread is reachable, none is drawn twice for the keyboard", async () => {
  const ui = await show([thread("main", "Main", { indicator: "unread-success" }), agent("a", { parentThreadId: "gone" }), thread("w", "Copy", { projectId: "p2" })]);
  expect(rows(ui.container).sort()).toEqual(["a", "main", "w"]);
});

test("switching project filters the list and the folder offers one step", async () => {
  const ui = await show([thread("main", "Main"), thread("other", "Other", { projectId: "p2" })]);
  only(ui, "alpha");
  expect(rows(ui.container)).toEqual(["main"]);
  fireEvent.click(await ui.findByText("14 файлов ещё не сохранены"));
  fireEvent.click(ui.getByText("Сохранить правки"));
  const call = JSON.stringify(ui.inspection.navigateCalls);
  expect(call).toContain("git commit");
  expect(call).toContain('"environmentId":"e1"');
});

test("white letters read on every project colour", () => {
  for (const hex of COLORS) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), hex).toBeGreaterThanOrEqual(4.5);
  }
});

test("the header names the state, and an agent leads back to its chat", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const threads = [thread("main", "Main"), agent("a", { status: "active" })];
  const head = (threadId: string) =>
    renderSlot(app.threadHeaderTitles[0]!, { threadId, projectId: "p1", environment: null }, {
      sidebarThreads: { status: "ready", threads, projects, sections: [] },
      rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
    });
  const main = head("main");
  main.getByText("Main");
  expect(main.container.querySelector("[aria-current]")!.getAttribute("title")).toContain("Ждёт своих агентов");
  expect(main.container.querySelector("[aria-current] .ws-dot")).toBeTruthy();
  cleanup();
  const ui = head("a");
  expect(ui.container.querySelector("[aria-current]")!.getAttribute("title")).toContain("работает");
  fireEvent.click(ui.getByTitle("Вернуться в чат: Main"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("main");
});

test("search, help, look and glass", async () => {
  const ui = await show([thread("main", "Main"), thread("x", "Отчёт")]);
  fireEvent.change(ui.getByLabelText("Найти чат"), { target: { value: "отч" } });
  const found = () => [...ui.container.querySelectorAll('a[href^="/threads/"]')].map((a) => a.getAttribute("href"));
  expect(found()).toEqual(["/threads/x"]);
  fireEvent.click(ui.getByRole("button", { name: "Очистить поиск" }));
  expect(rows(ui.container)).toHaveLength(2);
  choose(ui, LIST, "Как здесь всё устроено");
  fireEvent.click(ui.getByText("Понятно"));
  expect(document.activeElement).toBe(ui.getByRole("button", { name: LIST }));
  only(ui, "alpha");
  choose(ui, "Действия: alpha", "Название, цвет и значок");
  fireEvent.click(ui.getByText("🎨"));
  fireEvent.click(ui.getByText("Буква"));
  await waitFor(() => {
    const sets = ui.inspection.rpcCalls.filter((c: any) => c.method === "looks_set");
    expect(sets.map((c: any) => c.input.look)).toEqual([{ emoji: "🎨" }, {}]);
  });
  const css = () => document.querySelector("style[data-workspaces-glass]")!.textContent!;
  const air = css();
  choose(ui, "Действия: alpha", "Вид окна");
  fireEvent.click(ui.getByRole("radio", { name: /^Стекло/ }));
  expect(css()).toContain("app-layout-root");
  expect(css()).not.toBe(air);
  expect(document.documentElement.dataset.wsMaterial).toBe("glass");
  fireEvent.click(ui.getByRole("radio", { name: "Как в bb" }));
  expect(css()).not.toContain("app-layout-root");
  ui.lifecycle.unmount();
  expect(document.querySelector("style[data-workspaces-glass]")).toBeNull();
});

test("projects fold one by one and all at once, and the choice is kept", async () => {
  const list = [thread("main", "Main", { status: "active" }), thread("other", "Other", { projectId: "p2" })];
  let ui = await show(list);
  fireEvent.click(ui.getByRole("button", { name: /^Свернуть\s?alpha$/ }));
  expect(rows(ui.container)).toEqual(["other"]);
  ui.getByText(/^работает: \d/);
  choose(ui, LIST, "Свернуть все");
  expect(rows(ui.container)).toEqual([]);
  cleanup();
  ui = await show(list);
  expect(rows(ui.container)).toEqual([]);
  fireEvent.click(ui.getByRole("button", { name: /^Развернуть\s?beta$/ }));
  expect(rows(ui.container)).toEqual(["other"]);
  fireEvent.click(ui.getByRole("button", { name: /^Свернуть\s?beta$/ }));
  choose(ui, LIST, "Развернуть все");
  expect(rows(ui.container).sort()).toEqual(["main", "other"]);
  only(ui, "beta");
  expect(rows(ui.container)).toEqual(["other"]);
});

test("the helper opens its one chat and is not listed twice", async () => {
  let ui = await show([thread("main", "Main")]);
  fireEvent.click(ui.getByTitle("Чат над всеми проектами"));
  await waitFor(() => expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("help"));
  cleanup();
  ui = await show([thread("main", "Main"), thread("help", "Помощник", { status: "active" })], null, "help");
  await waitFor(() => expect(rows(ui.container)).toEqual(["main"]));
  fireEvent.click(ui.getByTitle("Чат над всеми проектами"));
  await waitFor(() => expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("help"));
  expect(ui.inspection.rpcCalls.filter((c: any) => c.method === "helper_open")).toEqual([]);
});

test("Onest reaches the whole app and goes away with the plugin", async () => {
  const root = document.documentElement.style;
  const ui = await show([thread("main", "Main")]);
  expect(root.getPropertyValue("--font-sans")).toContain("Onest");
  ui.lifecycle.unmount();
  expect(root.getPropertyValue("--font-sans")).toBe("");
});

test("fifteen projects: folded at first, and found by name in the switcher", async () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, name: `project ${i}`, isPersonal: false, href: "", settingsHref: "" }));
  const ui = await show([thread("a", "Chat A", { projectId: "m3" }), thread("b", "Chat B", { projectId: "m14" })], null, null, many);
  expect(rows(ui.container)).toEqual([]);
  expect(ui.getByRole("heading", { name: /^Проекты\s?15$/ })).toBeTruthy();
  const open = () => fireEvent.click(ui.getByTitle(/^(Выбрать|Показать только один) проект$/));
  open();
  fireEvent.change(ui.getByLabelText("Найти проект"), { target: { value: "14" } });
  fireEvent.keyDown(ui.getByLabelText("Найти проект"), { key: "Enter" });
  expect(rows(ui.container)).toEqual(["b"]);
  expect(ui.queryByLabelText("Найти проект")).toBeNull();
  open();
  fireEvent.click(ui.getByTitle("project 3"));
  expect(rows(ui.container)).toEqual(["a"]);
  open();
  fireEvent.keyDown(ui.getByLabelText("Найти проект"), { key: "Escape" });
  expect(ui.queryByLabelText("Найти проект")).toBeNull();
  open();
  fireEvent.pointerDown(document.body);
  expect(ui.queryByLabelText("Найти проект")).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "Ко всем проектам" }));
  expect(ui.getByRole("heading", { name: /^Проекты\s?15$/ })).toBeTruthy();
});

test("a project's name is kept out of translation, other labels are not", async () => {
  const stop = keepProjectNames(document);
  const label = (hidden: string, text: string) => {
    const span = document.createElement("span");
    span.innerHTML = `<span class="sr-only">${hidden}</span><span data-promptbox-full-label>${text}</span>`;
    document.body.append(span);
    return span.lastElementChild!;
  };
  const project = label("Project: ", "alpha");
  const place = label("Environment: ", "Project checkout");
  await waitFor(() => expect(project.getAttribute("translate")).toBe("no"));
  expect(place.hasAttribute("translate")).toBe(false);
  stop();
});

test("only an open question says it waits; an answer is news, once its agents are done", async () => {
  const fresh = { indicator: "unread-success", isUnread: true } as const;
  let ui = await show([thread("main", "Main", fresh), agent("a", { status: "active" })]);
  expect(ui.queryByText("Ждёт вас")).toBeNull();
  expect(ui.queryByText("Новые ответы")).toBeNull();
  cleanup();
  ui = await show([thread("main", "Main", fresh), agent("a")]);
  expect(ui.queryByText("Ждёт вас")).toBeNull();
  ui.getByText("Новые ответы");
  fireEvent.click(ui.getByRole("button", { name: /^Свернуть\s?alpha/ }));
  ui.getByText(/^новый ответ: \d/);
  cleanup();
  localStorage.removeItem("bb-plugin-workspace-ui:folded");
  ui = await show([thread("main", "Main", { hasPendingInteraction: true })]);
  ui.getByText("Ждёт вас");
  fireEvent.click(ui.getByRole("button", { name: /^Свернуть\s?alpha$/ }));
  ui.getByText(/^ждёт вас: \d/);
});

test("tabs: the stalest gives way, the open one never does", () => {
  let tabs: Tab[] = [];
  for (let i = 0; i < MAX_TABS; i++) tabs = visit(tabs, `t${i}`, i);
  tabs = visit(tabs, "t0", 100);
  tabs = visit(tabs, "new", 101);
  expect(tabs).toHaveLength(MAX_TABS);
  expect(tabs.map((t) => t.id)).toEqual(["t0", ...Array.from({ length: MAX_TABS - 2 }, (_, i) => `t${i + 2}`), "new"]);
  // A clock set back must not close the chat that was just opened.
  expect(visit(tabs, "late", -1).map((t) => t.id)).toContain("late");
  expect(neighbour(["a", "b", "c"], "b")).toBe("c");
  expect(neighbour(["a", "b"], "b")).toBe("a");
  expect(neighbour(["a"], "a")).toBeNull();
});

test("the strip switches and closes chats, and drops the ones that are gone", async () => {
  const app = await loadPluginApp(() => import("../app"));
  localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify([{ id: "x", at: 1 }, { id: "gone", at: 2 }, { id: "y", at: 3 }]));
  const threads = [thread("main", "Main"), thread("x", "Chat X", { hasPendingInteraction: true }), thread("y", "Chat Y")];
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "main", projectId: "p1", environment: null }, {
    sidebarThreads: { status: "ready", threads, projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
  });
  const open = () => JSON.parse(localStorage.getItem("bb-plugin-workspace-ui:tabs")!).map((t: Tab) => t.id);
  await waitFor(() => expect(open()).toEqual(["x", "y", "main"]));
  fireEvent.click(ui.getByRole("button", { name: /^Chat X\. Нужен ваш ответ/ }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain('"x"');
  fireEvent.click(ui.getByRole("button", { name: "Закрыть вкладку: Chat X" }));
  expect(open()).toEqual(["y", "main"]);
  fireEvent.click(ui.getByRole("button", { name: "Закрыть вкладку: Main" }));
  expect(JSON.stringify(ui.inspection.navigateCalls.at(-1))).toContain('"y"');
});

test("tabs stand by project, and the window wears the open chat's colour", async () => {
  expect(groupTabs(["a1", "b1", "a2"], (id) => id[0]!)).toEqual([["a", ["a1", "a2"]], ["b", ["b1"]]]);
  const threads = [thread("main", "Main"), thread("other", "Other", { projectId: "p2" })];
  await show(threads, "other");
  const tint = () => document.documentElement.style.getPropertyValue("--ws-tint");
  expect(tint()).toBe(COLORS[1]);
  cleanup();
  await show(threads, "main");
  expect(tint()).toBe(COLORS[0]);
  cleanup();
  const app = await loadPluginApp(() => import("../app"));
  localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify([{ id: "main", at: 1 }, { id: "other", at: 2 }]));
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "other", projectId: "p2", environment: null }, {
    sidebarThreads: { status: "ready", threads, projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
  });
  expect(ui.getByRole("group", { name: "beta" }).querySelector("[aria-current]")!.getAttribute("data-tab")).toBe("other");
  expect(ui.getByRole("group", { name: "alpha" }).querySelector("[data-tab]")!.getAttribute("data-tab")).toBe("main");
});

test("the agents page shows who works for whom, and changes an agent's settings", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const updates: any[] = [];
  const stopped: any[] = [];
  const threads = [thread("main", "Main"), agent("a", { status: "active" }), agent("b"), thread("solo", "Solo")];
  // With a second team on the page the finished ones fold away.
  const second = [thread("two", "Second"), thread("c", "Agent c", { parentThreadId: "two", status: "active" })];
  const ui = renderSlot(app.navPanels.find((p) => p.id === "agents")! as any, { subPath: "" } as any, {
    sidebarThreads: { status: "ready", threads: [...threads, ...second], projects, sections: [] },
    rpc: { looks_get: () => ({}) } as any,
    sdk: {
      threads: {
        defaultExecutionOptions: async () => ({ model: "m", reasoningLevel: "medium", permissionMode: "full", serviceTier: "default" }),
        output: async ({ threadId }: any) => ({ output: `said by ${threadId}` }),
        update: async (args: any) => (updates.push(args), {}),
        stop: async (args: any) => (stopped.push(args), {}),
      },
    } as any,
  });
  ui.getByText("Сейчас 2 агента работают");
  ui.getByText("Main");
  await ui.findAllByText("M");
  expect(ui.queryByText("Solo")).toBeNull();
  expect(ui.queryByText("Agent b")).toBeNull();
  fireEvent.click(ui.getByText("Показать закончивших: 1"));
  ui.getByText("Agent b");
  fireEvent.click(ui.getByText("Agent b"));
  await ui.findByText("said by b");
  // One open at a time; while it works there is no answer to show yet.
  fireEvent.click(ui.getByText("Agent a"));
  expect(ui.queryByText("said by b")).toBeNull();
  fireEvent.change(ui.getByLabelText("О чём докладывает главному чату"), { target: { value: "stuck" } });
  expect(updates).toEqual([{ threadId: "a", parentNotifications: "stuck" }]);
  fireEvent.click(ui.getByText("Остановить"));
  expect(stopped).toEqual([]);
  fireEvent.click(ui.getByText("Точно остановить?"));
  expect(stopped).toEqual([{ threadId: "a" }]);
});

test("a tab tells a main chat from an agent, and an agent stands after its main", async () => {
  const app = await loadPluginApp(() => import("../app"));
  localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify([{ id: "a", at: 1 }, { id: "solo", at: 2 }, { id: "main", at: 3 }]));
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "main", projectId: "p1", environment: null }, {
    sidebarThreads: { status: "ready", threads: [thread("main", "Main"), agent("a", { status: "active" }), thread("solo", "Solo")], projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
  });
  expect([...ui.container.querySelectorAll("[data-tab]")].map((n) => n.getAttribute("data-tab"))).toEqual(["main", "a", "solo"]);
  expect(ui.getByRole("button", { name: /^Agent a\. работает/ }).title).toMatch(/^Исполнитель\./);
  expect(ui.getByRole("button", { name: /^Solo\./ }).title).toMatch(/^Чат\./);
  fireEvent.click(ui.getByRole("button", { name: "Агенты этого чата: 1" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("agents");
});

test("an agent's tab leaves by itself once the agent is done, was read and a while has passed", async () => {
  const now = Date.now(), long = now - STAYS - 1000;
  const done = { experimental_statusChangedAt: long, lastReadAt: long };
  const spent = (more: Partial<Thread>, at = long) => isSpent(agent("a", { ...done, ...more }), at, now);
  expect(spent({})).toBe(true);
  expect(spent({ status: "error" })).toBe(true);
  // Each of these is a reason to stay.
  expect(spent({ status: "active" })).toBe(false);
  expect(spent({ hasPendingInteraction: true })).toBe(false);
  expect(spent({ isUnread: true })).toBe(false);
  expect(spent({ status: "error", isUnread: true })).toBe(false);
  expect(spent({ experimental_statusChangedAt: now - 1000 })).toBe(false);
  expect(spent({ lastReadAt: now - 1000 })).toBe(false);
  expect(spent({}, now - 1000)).toBe(false);
  // Leaving a chat counts as a look at it, and never brings a closed tab back.
  expect(leave([{ id: "a", at: 1 }, { id: "b", at: 2 }], "a", 9)).toEqual([{ id: "a", at: 9 }, { id: "b", at: 2 }]);
  expect(leave([{ id: "b", at: 2 }], "a", 9)).toEqual([{ id: "b", at: 2 }]);

  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"], now });
  try {
    const app = await loadPluginApp(() => import("../app"));
    const stored = () => JSON.parse(localStorage.getItem("bb-plugin-workspace-ui:tabs")!).map((t: Tab) => t.id);
    localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify([["main", 1], ["solo", 1], ["old", 1], ["busy", 1], ["fresh", 1], ["pane", 1]].map(([id, at]) => ({ id, at }))));
    // The agent open in the other half of the window keeps its tab.
    const pane = document.body.appendChild(document.createElement("div"));
    pane.innerHTML = '<nav class="ws-tabs"><i data-tab="pane" aria-current="page"></i></nav>';
    const threads = [thread("main", "Main"), thread("solo", "Solo", done), agent("old", done), agent("busy", { ...done, status: "active" }), agent("fresh", { ...done, experimental_statusChangedAt: now }), agent("pane", done)];
    const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "main", projectId: "p1", environment: null }, {
      sidebarThreads: { status: "ready", threads, projects, sections: [] },
      rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
    });
    expect(stored()).toEqual(["main", "solo", "busy", "fresh", "pane"]);
    act(() => void vi.advanceTimersByTime(STAYS - 60_000));
    expect(stored()).toContain("fresh");
    act(() => void vi.advanceTimersByTime(120_000));
    expect(stored()).toEqual(["main", "solo", "busy", "pane"]);
    expect(ui.container.querySelector("[data-tab=fresh]")).toBeNull();
    pane.remove();
  } finally {
    vi.useRealTimers();
  }
});

test("in the strip a project is named once, a main chat keeps its title and an agent has one only while it is open", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const threads = [
    thread("main", "Shop"), agent("t1", { displayTitle: "Тестировщик: корзина" }), agent("t2", { displayTitle: "Тестировщик: оплата" }), agent("d", { displayTitle: "Дизайнер: иконки" }),
    thread("solo", "Notes"), thread("far", "Other", { projectId: "p2" }),
  ];
  localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify(["t1", "far", "d", "solo", "main", "t2"].map((id, at) => ({ id, at: Date.now() + at }))));
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "far", projectId: "p2", environment: null }, {
    sidebarThreads: { status: "ready", threads, projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }), roles_get: () => ({}), crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, ""])) } as any,
  });
  const alpha = await ui.findByRole("group", { name: "alpha" });
  await waitFor(() => expect(alpha.querySelector("[data-tab=d] button")!.getAttribute("title")).toMatch(/^Дизайнер\. Дизайнер: Иконки/));
  expect([...alpha.querySelectorAll("[data-tab]")].map((n) => n.getAttribute("data-tab"))).toEqual(["main", "t1", "d", "t2", "solo"]);
  const shown = (id: string) => alpha.querySelector(`[data-tab=${id}] button`)!.textContent;
  expect(["main", "t1", "d", "t2", "solo"].map(shown)).toEqual(["Shop", "", "", "", "Notes"]);
  expect(within(alpha).getAllByTitle("alpha")).toHaveLength(1);
  // The pictures stand evenly: nothing stretches or squeezes them.
  const cell = (id: string) => alpha.querySelector<HTMLElement>(`[data-tab=${id}]`)!.closest<HTMLElement>(".ws-cell")!.style;
  expect(["t1", "d", "t2"].map((id) => [cell(id).width, cell(id).minWidth, cell(id).flexShrink])).toEqual(Array(3).fill(["32px", "32px", "0"]));
  expect(parseInt(cell("main").minWidth)).toBeGreaterThan(80);
  cleanup();
  const open = renderSlot(app.threadHeaderTitles[0]!, { threadId: "t1", projectId: "p1", environment: null }, {
    sidebarThreads: { status: "ready", threads, projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }), roles_get: () => ({}), crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, ""])) } as any,
  });
  await waitFor(() => expect(open.container.querySelector("[aria-current]")!.textContent).toContain("Тестировщик: Корзина"));
});

test("leaving a chat does not crash when the browser's scroll returns a promise", async () => {
  // New Chromium does; an effect that passes it on makes React call it on the way out.
  const before = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = (() => Promise.resolve()) as never;
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const app = await loadPluginApp(() => import("../app"));
    const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "a", projectId: "p1", environment: null }, {
      sidebarThreads: { status: "ready", threads: [thread("a", "One")], projects, sections: [] },
      rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
    });
    await ui.findAllByText("One");
    ui.unmount();
    expect(error.mock.calls.map(String).filter((c) => c.includes("not a function") || c.includes("must not return"))).toEqual([]);
  } finally {
    Element.prototype.scrollIntoView = before;
    error.mockRestore();
  }
});

test("models get short names", () => {
  expect(["claude-opus-5-6", "claude-haiku-4-5-20251001", "gpt-6.3-astra", "gpt-6", "llmbots/qwen4-35b-a3b-uncensored"].map(modelName)).toEqual([
    "Opus 5.6", "Haiku 4.5", "GPT-6.3 Astra", "GPT-6", "Qwen4 35b",
  ]);
});

test("every tab has its own menu, and a row copies its own link", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const write = vi.fn(async () => undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write, write } });
  localStorage.setItem("bb-plugin-workspace-ui:tabs", JSON.stringify([{ id: "a", at: 1 }, { id: "b", at: 2 }]));
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "b", projectId: "p1", environment: null }, {
    sidebarThreads: { status: "ready", threads: [thread("a", "One"), thread("b", "Two")], projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
  });
  for (const id of ["a", "b"]) {
    const tab = ui.container.querySelector(`[data-tab=${id}]`)!;
    // The three dots only: the link is copied from the menu.
    expect(tab.querySelectorAll(".ws-more").length).toBe(1);
    expect(tab.querySelectorAll(".ws-copy").length).toBe(0);
  }
  fireEvent.click(ui.getByRole("button", { name: "Новый чат" }));
  expect(JSON.stringify(ui.inspection.navigateCalls.at(-1))).toMatch(/compose/i);
  cleanup();
  const panel = await show([thread("a", "One"), thread("b", "Two")], "b");
  fireEvent.click(panel.getByLabelText("Скопировать ссылку на чат: One"));
  await panel.findByLabelText("Ссылка скопирована: One");
});

test("the board keeps the user's order, takes in new projects and loses none", () => {
  const board: Board = { groups: [{ id: "w", name: "Работа", projects: ["b", "gone"] }], loose: ["a", "me"] };
  const now = arrange(board, ["a", "b", "new", "me"], "me");
  expect(now).toEqual({ groups: [{ id: "w", name: "Работа", projects: ["b"] }], loose: ["a", "new", "me"] });
  expect(moveProject(now, "a", "w", "b").groups[0]!.projects).toEqual(["a", "b"]);
  expect(moveProject(now, "b", null, null)).toEqual({ groups: [{ id: "w", name: "Работа", projects: [] }], loose: ["a", "new", "me", "b"] });
  expect(moveProject(now, "a", null, "a")).toBe(now);
  expect(step(now, "me", -1).loose).toEqual(["a", "me", "new"]);
  expect(step(now, "a", 1).loose).toEqual(["new", "a", "me"]);
  expect(step(now, "a", -1)).toBe(now);
  expect(removeGroup(now, "w")).toEqual({ groups: [], loose: ["b", "a", "new", "me"] });
  const two = { ...now, groups: [...now.groups, { id: "p", name: "Личные", projects: [] }] };
  expect(moveGroup(two, "p", "w").groups.map((g) => g.id)).toEqual(["p", "w"]);
  expect(moveGroup(two, "w", null).groups.map((g) => g.id)).toEqual(["p", "w"]);
});

test("a project is dragged into a group, a new group asks for its name, a removed one keeps its projects", async () => {
  const saved: Board[] = [];
  const ui = await show([thread("a", "One")], null, null, projects, { groups: [{ id: "w", name: "Работа", projects: [] }], loose: [] }, saved);
  await ui.findByText("Работа");
  ui.getByText(/^Перетащите сюда проект/);
  const head = ui.getByTitle(/^beta\. Чтобы переставить/).parentElement!;
  const dataTransfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
  fireEvent.dragStart(head, { dataTransfer });
  const group = ui.getByRole("region", { name: "Группа Работа" });
  fireEvent.dragOver(group, { dataTransfer });
  expect(ui.container.querySelectorAll("[data-drop-line]")).toHaveLength(1);
  fireEvent.drop(group, { dataTransfer });
  expect(saved.at(-1)).toEqual({ groups: [{ id: "w", name: "Работа", projects: ["p2"] }], loose: ["p1"] });
  expect(ui.container.querySelectorAll("[data-drop-line]")).toHaveLength(0);

  fireEvent.click(ui.getByLabelText("Оформить группу Работа"));
  fireEvent.click(ui.getByText("Убрать группу"));
  expect(saved.at(-1)!.groups).toHaveLength(1);
  fireEvent.click(ui.getByText("Точно убрать? Проекты останутся"));
  expect(saved.at(-1)).toEqual({ groups: [], loose: ["p2", "p1"] });
  choose(ui, LIST, "Новая группа проектов");
  const field = ui.getByLabelText("Название группы");
  fireEvent.change(field, { target: { value: "Личные" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(saved.at(-1)!.groups.map((g) => g.name)).toEqual(["Личные"]);
});

test("a project added from the new-chat picker is picked, one added elsewhere is not", async () => {
  const pick = vi.fn();
  const Probe = ({ ids }: { ids: string[] }) => (usePickNewProject(ids, true, () => true, pick), null);
  const ui = render(<Probe ids={["a"]} />);
  ui.rerender(<Probe ids={["a", "b"]} />);
  expect(pick).not.toHaveBeenCalled();
  const item = document.createElement("div");
  item.setAttribute("cmdk-item", "");
  item.dataset.value = "new-project";
  document.body.append(item);
  fireEvent.click(item);
  item.remove();
  ui.rerender(<Probe ids={["a", "b", "c"]} />);
  ui.rerender(<Probe ids={["a", "b", "c", "d"]} />);
  expect(pick.mock.calls).toEqual([["c"]]);
});

test("the user picks the models for agents and says what each is for", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const saved: any[] = [];
  const model = (id: string) => ({ id, about: "", efforts: ["low"] });
  const ui = renderSlot(app.navPanels.find((p) => p.id === "agents")! as any, { subPath: "" } as any, {
    sidebarThreads: { status: "ready", threads: [thread("solo", "Solo")], projects, sections: [] },
    rpc: {
      looks_get: () => ({}),
      router_get: () => saved.at(-1) ?? { on: true, models: {} },
      router_set: (next: any) => (saved.push(next), next),
      router_catalog: () => [{ id: "codex", name: "Codex", models: [model("gpt-6.3-astra"), model("gpt-5.6-luna")], limits: [{ model: null, used: 88, resetsAt: null }] }],
    } as any,
  });
  await ui.findByText(/^Главный чат сам подбирает модель.*Можно брать: 1\.$/);
  fireEvent.click(ui.getByText("Выбрать модели и для чего они"));
  ui.getByText(/88%/);
  expect(ui.queryByText("GPT-5.6 Luna")).toBeNull();
  fireEvent.click(ui.getByText("Показать остальные: 1"));
  fireEvent.click(ui.getByRole("checkbox", { name: "GPT-5.6 Luna" }));
  expect(saved.at(-1).models).toEqual({ "codex/gpt-5.6-luna": { on: true, use: "" } });
  const use = ui.getByLabelText("Для чего GPT-6.3 Astra");
  fireEvent.change(use, { target: { value: "Только проверка" } });
  fireEvent.blur(use);
  expect(saved.at(-1).models["codex/gpt-6.3-astra"]).toEqual({ on: true, use: "Только проверка" });
  expect(saved.at(-1).models["codex/gpt-5.6-luna"].on).toBe(true);
  fireEvent.click(ui.getByRole("checkbox", { name: "Включено" }));
  expect(saved.at(-1).on).toBe(false);
  expect(ui.queryByText("Выбрать модели и для чего они")).toBeNull();
});

test("the conversation look can be switched off and leaves nothing behind", async () => {
  const ui = await show([thread("main", "Main")]);
  const look = () => document.querySelector("style[data-workspaces-chat]");
  expect(look()).not.toBeNull();
  choose(ui, LIST, "Вид окна");
  fireEvent.click(ui.getByLabelText("Цветная переписка"));
  expect(look()).toBeNull();
  fireEvent.click(ui.getByLabelText("Цветная переписка"));
  expect(look()).not.toBeNull();
  ui.unmount();
  expect(look()).toBeNull();
});

test("a new chat opens in the project the user is in, by click and by keys", async () => {
  const go = vi.fn();
  const Probe = ({ at }: { at?: string }) => (useNewChatHere(() => at, go), null);
  const nav = document.createElement("div");
  nav.dataset.bbPlugin = "navigation";
  nav.innerHTML = '<button aria-label="Новый чат (⌘ N)" aria-keyshortcuts="Meta+N"><i></i></button><button aria-label="Главная"></button>';
  document.body.append(nav);
  const tick = () => new Promise((done) => setTimeout(done, 5));
  const ui = render(<Probe at="p1" />);
  fireEvent.click(nav.querySelector("i")!);
  await tick();
  expect(go.mock.calls).toEqual([["p1"]]);
  ui.rerender(<Probe at="p2" />);
  fireEvent.keyDown(document.body, { code: "KeyN", metaKey: true });
  fireEvent.keyDown(document.body, { code: "KeyN", metaKey: true, shiftKey: true });
  fireEvent.click(nav.querySelectorAll("button")[1]!);
  await tick();
  expect(go.mock.calls).toEqual([["p1"], ["p2"]]);
  ui.rerender(<Probe />);
  fireEvent.click(nav.querySelector("i")!);
  await tick();
  expect(go).toHaveBeenCalledTimes(2);
  nav.remove();
});

test("what has been begun is not lost on the way to a new chat", () => {
  const all = [{ id: "a", isPersonal: false }, { id: "new", isPersonal: false }, { id: "me", isPersonal: true }];
  const [a, , me] = all;
  const chats = [{ projectId: "a" }, { projectId: "me" }];
  // Nothing begun: a new chat stays where the open one is.
  expect(chatProject(me, all, chats)).toBe("me");
  beginProject("new");
  expect(chatProject(me, all, chats)).toBe("new");
  expect(chatProject(undefined, all, chats)).toBe("new");
  expect(chatProject(a, all, chats)).toBe("a");
  // The first chat of the project is there: from now on it is like the others.
  expect(newestProject(all, [...chats, { projectId: "new" }])).toBeUndefined();
  expect(chatProject(me, all, chats)).toBe("me");
  noteWritten("a", "Половина мысли");
  expect(chatProject(me, all, chats)).toBe("a");
  noteWritten("a", " ");
  expect(chatProject(me, all, chats)).toBe("me");
});

test("a folder becomes a project, and the message is written in it", async () => {
  const made: any[] = [];
  const sdk = {
    hosts: { list: async () => [{ id: "h", status: "connected" }], pickFolder: async () => ({ path: "/work/Мой сайт/" }) },
    projects: { create: async (args: any) => (made.push(args), { id: "p2" }) },
  };
  const app = await loadPluginApp(() => import("../app"));
  const ui = renderSlot(app.threadLists[0]!, { activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: document.createElement("div") }, {
    sidebarThreads: { status: "ready", threads: [thread("solo", "Solo")], projects, sections: [] }, sdk,
    rpc: { looks_get: () => ({}), looks_pin: () => ({}), board_get: () => EMPTY, helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }), status: () => ({}) } as any,
  } as any);
  fireEvent.click(ui.getByRole("button", { name: "Новый проект" }));
  await waitFor(() => expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("p2"));
  expect(made).toEqual([{ name: "Мой сайт", source: { type: "local_path", hostId: "h", path: "/work/Мой сайт/" } }]);
  beginProject("");
});

test("a message that would go past the project just added says so", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const bound = app.composerCustomizations.find((c) => c.id === "bound")!.banners![0]!;
  const all = [...projects, { id: "me", name: "Personal", isPersonal: true, href: "", settingsHref: "" }];
  const draw = (projectId: string) =>
    renderSlot(bound as any, {} as any, { composer: { scope: { kind: "new-thread", projectId } }, sidebarThreads: { status: "ready", threads: [], projects: all, sections: [] }, rpc: { looks_get: () => ({}) } } as any);
  expect(draw("me").container.textContent).toBe("");
  beginProject("p2");
  expect(draw("p2").container.textContent).toBe("");
  const ui = draw("me");
  expect(ui.container.textContent).toContain("Сообщение уйдёт в «Личное», а не в новый проект");
  fireEvent.click(ui.getByRole("button", { name: "Писать в «beta»" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("p2");
  beginProject("");
});

const place = (id: string, label: string, more: object = {}) => ({
  id, label, icon: { kind: "host", name: "search" }, action: { kind: "search-threads" }, isDisabled: false, isVisible: true,
  isLoading: false, pluginId: null, shortcut: null, badge: null, ...more,
}) as any;

test("the column holds the few places to go, and the rest is one click away", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const items = [
    place("__bb__/new-thread", "New thread", { shortcut: { label: "⌘N", ariaKeyShortcuts: "Meta+N" } }),
    place("__bb__/extensions", "Plugins"),
    place("other/page", "Their page", { isVisible: false }),
    place("workspace-ui/connectors", "Connectors"),
    place("__bb__/automations", "Automations"),
    place("__bb__/skills", "Skills"),
    place("__bb__/search-threads", "Search"),
    place("workspace-ui/skills", "Скиллы"),
    place("workspace-ui/agents", "Агенты"),
  ];
  const top = (more: object) => renderSlot(app.experimentalSidebarNavigations[0]! as any, { isCompactViewport: false, placement: "list", experimental_Original: () => null } as any, { sidebarNavigation: { items, ...more } } as any);
  let ui = top({ isHomeActive: true });
  const lines = () => [...ui.getByRole("navigation", { name: "Разделы" }).querySelectorAll("button")].map((b) => b.textContent);
  expect(lines()).toEqual(["Новый чат", "Агенты", "Скиллы", "Ещё"]);
  // The marker is what sends a new chat to the project the user is in.
  expect(ui.container.querySelector("[data-ws-new-chat]")!.getAttribute("aria-keyshortcuts")).toBe("Meta+N");
  fireEvent.click(ui.getByText("Ещё"));
  // What the user hid in bb is still reachable; what the plugin has itself is not said twice.
  expect(lines()).toEqual(["Новый чат", "Агенты", "Скиллы", "Ещё", "Коннекторы", "Плагины", "Автоматизации", "Their page"]);
  fireEvent.click(ui.getByText("Плагины"));
  fireEvent.click(ui.getByText("Агенты"), { metaKey: true });
  expect(JSON.stringify(ui.inspection.sidebarNavigationCalls)).toMatch(/extensions.*current.*agents.*split/);
  // The language is read from bb's labelled buttons: the column's own must not answer for them.
  expect(ui.container.querySelectorAll("nav [aria-label]")).toHaveLength(0);
  cleanup();
  localStorage.clear();
  ui = top({ activeItemId: "__bb__/extensions", isHomeActive: false });
  expect(lines()).toEqual(["Новый чат", "Агенты", "Скиллы", "Ещё", "Плагины"]);
  // Words typed where there is no list lead back to it.
  fireEvent.change(ui.getByLabelText("Найти чат"), { target: { value: "а" } });
  expect(JSON.stringify(ui.inspection.sidebarNavigationCalls)).toMatch(/home/i);
  const list = await show([thread("main", "Main"), thread("x", "Аист")]);
  expect(list.container.querySelector("input")).toBeNull();
  expect(list.queryByText("Main")).toBeNull();
  list.getByText("Аист");
});

test("before 1.1 there was only glass, on or off: off stays bb's own look", async () => {
  await show([thread("main", "Main")]);
  expect(document.documentElement.dataset.wsMaterial).toBe("air");
  cleanup();
  expect(document.documentElement.dataset.wsMaterial).toBeUndefined();
  localStorage.setItem("bb-plugin-workspace-ui:glass", "false");
  await show([thread("main", "Main")]);
  expect(document.documentElement.dataset.wsMaterial).toBe("plain");
});

test("the three dots work from the keyboard", async () => {
  const ui = await show([thread("main", "Main")]);
  const dots = ui.getByRole("button", { name: LIST });
  fireEvent.click(dots);
  const items = ui.getAllByRole("menuitem");
  expect(document.activeElement).toBe(items[0]);
  fireEvent.keyDown(items[0]!, { key: "ArrowUp" });
  expect(document.activeElement).toBe(items.at(-1));
  fireEvent.keyDown(items.at(-1)!, { key: "Escape" });
  expect(ui.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(dots);
  fireEvent.click(dots);
  fireEvent.pointerDown(document.body);
  expect(ui.queryByRole("menu")).toBeNull();
});

test("groups that were on their way do not wipe what the user is typing", async () => {
  const app = await loadPluginApp(() => import("../app"));
  let read!: (board: Board) => void;
  let write!: () => void;
  const ui = renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: Object.assign(document.createElement("div"), { scrollTo: vi.fn() }) as never },
    {
      sidebarThreads: { status: "ready", threads: [], projects, sections: [] },
      rpc: {
        looks_get: () => ({}), looks_pin: () => ({}), helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }),
        board_get: () => new Promise<Board>((done) => (read = done)),
        board_set: ({ next }: { next: Board }) => new Promise<Board>((done) => (write = () => done(next))),
      } as any,
    },
  );
  choose(ui, LIST, "Новая группа проектов");
  const field = () => ui.getByLabelText<HTMLInputElement>("Название группы");
  fireEvent.change(field(), { target: { value: "Мои клиенты" } });
  await act(async () => read(EMPTY));
  expect(field().value).toBe("Мои клиенты");
  await act(async () => write());
  expect(field().value).toBe("Мои клиенты");
});

test("the header counts only the agents its page shows", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const ui = renderSlot(app.threadHeaderTitles[0]!, { threadId: "main", projectId: "p1", environment: null }, {
    sidebarThreads: { status: "ready", threads: [thread("main", "Main"), agent("a"), agent("inner", { isHidden: true })], projects, sections: [] },
    rpc: { looks_get: () => ({}), helper_get: () => ({ threadId: null }) } as any,
  });
  expect(ui.getByRole("button", { name: "Агенты этого чата: 1" })).toBeTruthy();
});
