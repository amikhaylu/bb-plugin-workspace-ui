// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { setPick } from "../follow";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stepWords, translateSteps } from "../steps";
import { besideTab } from "../tabs";
import type { Thread } from "../model";

const HOUR = 3_600_000;
// One moment for all threads: a tick between two would change their order.
const NOW = Date.now();
const thread = (id: string, title: string, more: Partial<Thread> = {}): Thread =>
  ({
    id, projectId: "p1", title, titleFallback: null, displayTitle: title, parentThreadId: null, parentNotifications: "auto", providerId: "claude-code",
    status: "idle", queuedWork: "none", hasPendingInteraction: false, activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "none", isPinned: false, isArchived: false, isHidden: false, href: `/threads/${id}`, environment: { id: "e1", branchName: "draft", isWorktree: false },
    createdAt: 0, latestAttentionAt: NOW - HOUR, experimental_statusChangedAt: 0, ...more,
  }) as Thread;
const projects = [
  { id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" },
  { id: "p2", name: "beta", isPersonal: false, href: "", settingsHref: "" },
];
const agent = (id: string, more: Partial<Thread> = {}) => thread(id, `Agent ${id}`, { parentThreadId: "main", ...more });
const state = (threads: Thread[]) => ({ status: "ready" as const, threads, projects, sections: [] });

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  localStorage.setItem("bb-plugin-workspace-ui:help", "false");
});
afterEach(cleanup);

test("steps are named in Russian, and an unknown wording stays whole", () => {
  expect(stepWords("Ran 2 commands, viewed 8 images")).toBe("Выполнил 2 команды, посмотрел 8 картинок");
  expect(stepWords("Ran 11 commands, explored 4 files, 1 list, viewed 21 images")).toBe("Выполнил 11 команд, изучил 4 файла, 1 список, посмотрел 21 картинку");
  expect(stepWords("Researched 2 search queries, 1 web page")).toBe("Нашёл в интернете: 2 запроса, 1 страницу");
  expect(stepWords("2m 1s")).toBe("2 мин 1 с");
  expect(stepWords("4 errors")).toBe("4 ошибки");
  expect([stepWords("1 thread updated"), stepWords("2 threads updated")]).toEqual(["Новости от агентов: 1", "Новости от агентов: 2"]);
  for (const text of ["Ran 2 commands, juggled 3 balls", "cat file", "toString", "constructor", "3 parrots", ""]) expect(stepWords(text)).toBeNull();
});

test("only bb's own words in a chip change, also later ones, and all come back", async () => {
  const host = document.createElement("div");
  host.innerHTML = `<div data-timeline-row-id="1"><div class="group/timeline-row"><button><span class="v">Ran 1 command</span><a>finished</a><span class="mono"><code>error</code></span></button></div><p>finished</p></div><div data-timeline-items><div role="button"><div class="relative my-1 pl-3"><p class="r"><a class="prompt-mention-pill">Bob</a> completed:<br>completed:</p></div></div></div>`;
  document.body.append(host);
  const stop = translateSteps(document);
  const verb = host.querySelector(".v")!;
  expect(verb.textContent).toBe("Выполнил 1 команду");
  expect([host.querySelector("a"), host.querySelector("code"), host.querySelector("p")].map((e) => e!.textContent)).toEqual(["finished", "error", "finished"]);
  expect(host.querySelector(".r")!.textContent).toBe("Bob закончил:completed:");
  verb.firstChild!.nodeValue = "Ran 2 commands";
  await waitFor(() => expect(verb.textContent).toBe("Выполнил 2 команды"));
  stop();
  expect(verb.textContent).toBe("Ran 2 commands");
  host.remove();
});

test("the keyboard walks the tabs round, from any page", () => {
  const ids = ["a", "b", "c"];
  expect([besideTab("c", 1, ids), besideTab("a", -1, ids), besideTab(null, 1, ids), besideTab(null, -1, ids)]).toEqual(["a", "c", "a", "c"]);
  expect(besideTab("a", 1, ["a"])).toBeNull();
  expect(besideTab(null, 1, [])).toBeNull();
});

test("the new chat screen names every chat once, what waits first", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const threads = [
    thread("main", "Main"), agent("q", { hasPendingInteraction: true }), thread("n", "News", { indicator: "unread-success" }),
    thread("w", "Works", { status: "active" }), thread("x", "Other", { projectId: "p2" }), thread("gone", "Gone", { isArchived: true }),
  ];
  const at = (projectId: string | null) => renderSlot(app.homepageSections[0]!, { projectId }, { sidebarThreads: state(threads), rpc: { looks_get: () => ({}) } as any });
  const names = (ui: ReturnType<typeof at>, tab: string) => {
    fireEvent.click(ui.getByRole("tab", { name: new RegExp(tab) }));
    return [...ui.getByRole("tabpanel").querySelectorAll("button")].map((b) => b.title);
  };
  const ui = at(null);
  // What waits opens by itself; a chat whose agent asks waits too.
  expect(ui.getByRole("tab", { selected: true }).textContent).toBe("Ждёт вас1");
  expect(["Ждёт", "Работают", "Новые", "Недавние"].map((tab) => names(ui, tab))).toEqual([["Main"], ["Works"], ["News"], ["Other"]]);
  expect(ui.getByRole("region", { name: "Проекты" }).textContent).toContain("3 чата");
  ui.unmount();
  expect(names(at("p1"), "Недавние")).toEqual([]);
});

test("agents that finished long ago go to the archive on request and come back", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const calls: string[] = [];
  const old = { latestAttentionAt: Date.now() - 30 * HOUR };
  const threads = [
    thread("main", "Main", old), agent("old", old), agent("recent"), agent("busy", { ...old, status: "active" }), agent("failed", { ...old, status: "error" }),
    agent("copy", { ...old, environment: { id: "e2", branchName: "b", isWorktree: true } as never }),
    agent("boss", old), agent("under", { parentThreadId: "boss" }),
  ];
  const ui = renderSlot(app.navPanels.find((p) => p.id === "agents")! as any, { subPath: "" } as any, {
    sidebarThreads: state(threads),
    rpc: { looks_get: () => ({}) } as any,
    sdk: { threads: {
      defaultExecutionOptions: async () => ({ model: "m", reasoningLevel: "medium" }),
      archive: async ({ threadId }: any) => calls.push(`-${threadId}`),
      unarchive: async ({ threadId }: any) => calls.push(`+${threadId}`),
    } } as any,
  });
  ui.getByText("Давно закончили: 1 агент");
  expect(calls).toEqual([]);
  fireEvent.click(ui.getByText("Убрать в архив"));
  await ui.findByText("В архиве: 1 агент");
  fireEvent.click(ui.getByText("Вернуть"));
  await ui.findByText("Давно закончили: 1 агент");
  expect(calls).toEqual(["-old", "+old"]);
});

test("search looks inside the conversations and opens the message", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const search = vi.fn(async () => ({
    active: { results: [
      { thread: { id: "a", projectId: "p1", title: "Alpha chat", archivedAt: null }, matches: [{ sourceKind: "title", sourceSeq: null, text: "x", highlightRanges: [] }, { sourceKind: "user_message", sourceSeq: 7, text: "про голос тут", highlightRanges: [{ start: 4, end: 9 }] }] },
      { thread: { id: "t", projectId: "p1", title: "Only title", archivedAt: null }, matches: [{ sourceKind: "title", sourceSeq: null, text: "голос", highlightRanges: [] }] },
    ] },
    archived: { results: [{ thread: { id: "b", projectId: "p2", title: "Beta chat", archivedAt: 5 }, matches: [{ sourceKind: "assistant_message", sourceSeq: 9, text: "голос", highlightRanges: [] }] }] },
  }));
  const ui = renderSlot(app.threadLists[0]!, { activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: document.createElement("div") }, {
    sidebarThreads: state([thread("a", "Alpha chat")]),
    rpc: { looks_get: () => ({}), looks_pin: () => ({}), board_get: () => ({ groups: [], loose: [] }), helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }), status: () => ({}) } as any,
    sdk: { threads: { search, defaultExecutionOptions: async () => null } } as any,
  });
  const field = ui.getByLabelText("Найти чат");
  fireEvent.change(field, { target: { value: "го" } });
  ui.getByText(/ещё пару букв/);
  fireEvent.change(field, { target: { value: "голос" } });
  await ui.findByText("Beta chat");
  expect(search).toHaveBeenCalledTimes(1);
  expect(ui.container.querySelector("mark")!.textContent).toBe("голос");
  expect(ui.queryByText("Only title")).toBeNull();
  ui.getByText("beta, в архиве");
});

test("a long project shows a few chats and the living ones, a folded one keeps the open chat", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const threads = Array.from({ length: 9 }, (_, i) => thread(`t${i}`, `T${i}`, { latestAttentionAt: NOW - (i + 1) * HOUR, ...(i === 7 ? { status: "active" as const } : {}) }));
  const show = (activeThreadId: string | null) => {
    const scroller = document.createElement("div");
    scroller.scrollTo = vi.fn() as never;
    return renderSlot(app.threadLists[0]!, { activeThreadId, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: scroller }, {
      sidebarThreads: state(threads),
      rpc: { looks_get: () => ({}), looks_pin: () => ({}), board_get: () => ({ groups: [], loose: [] }), helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }), status: () => ({}) } as any,
    });
  };
  const ui = show("t8");
  const rows = () => threads.filter((t) => ui.queryByText(t.displayTitle)).map((t) => t.id);
  expect(rows()).toEqual(["t0", "t1", "t2", "t3", "t4", "t7", "t8"]);
  fireEvent.click(ui.getByText("Ещё 2 чата"));
  expect(rows()).toHaveLength(9);
  fireEvent.click(ui.getByRole("button", { name: /^Свернуть\s?alpha$/ }));
  expect(rows()).toEqual(["t8"]);
});

test("the chat's team is above the message field: a line when all finished, the busy ones while they work", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const team = app.composerCustomizations.find((c) => c.id === "team")!.banners![0]!;
  const show = (threads: Thread[], threadId = "main") =>
    renderSlot(team as any, {} as any, {
      context: { threadId, projectId: "p1" },
      sidebarThreads: state(threads),
      rpc: { roles_get: () => ({}), crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, ""])), crew_pulse: () => ({}) } as any,
    } as any);
  let ui = show([thread("main", "Main"), agent("done")]);
  ui.getByText("1 агент, все закончили");
  expect(ui.container.querySelectorAll("li")).toHaveLength(0);
  ui.unmount();
  ui = show([thread("main", "Main"), agent("done"), agent("w", { status: "active" }), agent("q", { hasPendingInteraction: true }), thread("x", "Other", { status: "active" })]);
  ui.getByText("1 в работе, всего 3");
  // Who asks stands first.
  expect([...ui.container.querySelectorAll("li button")].map((b) => b.getAttribute("title") ?? b.textContent)).toEqual(["Agent q", "Agent w", "Вся команда: 3 агента"]);
  ui.getByText("Ждёт вашего ответа");
  fireEvent.click(ui.getByText("Agent q"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain('"q"');
  fireEvent.click(ui.getByText("Команда"));
  expect(ui.queryByText("Agent q")).toBeNull();
  ui.unmount();
  // An agent has no team of its own, and a chat without agents shows nothing.
  expect(show([thread("main", "Main"), agent("w", { status: "active" })], "w").container.textContent).toBe("");
});
