// @vitest-environment jsdom
/** What bb's icon counts as unread must be seen in the panel, and must go out
 * once the main chat is read: bb itself marks no agent's chat in any list. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { setPick } from "../follow";
import { itemsOf } from "../items";
import { buildTree, isNews, readWith, stateOf, untold, type Thread } from "../model";
import { dress } from "../ui";

const HOUR = 36e5;
const thread = (id: string, more: Partial<Thread> = {}): Thread =>
  ({
    id, projectId: "p1", title: id, titleFallback: null, displayTitle: id, parentThreadId: null,
    lifecycleOwnerThreadId: null, parentNotifications: "auto", sourceThreadId: null, sectionId: null,
    originKind: null, originPluginId: null, providerId: "claude-code", status: "idle", runtimeStatus: "idle",
    queuedWork: "none", hasPendingInteraction: false,
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "none", indicatorLabel: null, isUnread: false, isPinned: false, pinnedAt: null, pinSortKey: null,
    isArchived: false, archivedAt: null, href: `/threads/${id}`, isHidden: false, environment: null,
    experimental_workEnvironmentIds: [], host: null, createdAt: 1, updatedAt: 1, lastReadAt: 1,
    latestAttentionAt: Date.now() - HOUR, experimental_statusChangedAt: 0, ...more,
  }) as Thread;
/** As bb gives it: an unread agent has no indicator, only the flag. */
const agent = (id: string, more: Partial<Thread> = {}) => thread(id, { parentThreadId: "main", ...more });
const unread = { isUnread: true } as const;

const projects = [{ id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" }];
const state = (threads: Thread[]) => ({ status: "ready" as const, threads, projects, sections: [] });
const rpc = { looks_get: () => ({}), looks_pin: () => ({}), board_get: () => ({ groups: [], loose: [] }), helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }), status: () => ({}) } as any;
const marks = () => {
  const read: string[] = [];
  return { read, sdk: { threads: { markRead: async ({ threadId }: any) => (read.push(threadId), {}) } } as any };
};

async function list(threads: Thread[], sdk: any = marks().sdk) {
  const app = await loadPluginApp(() => import("../app"));
  const scroller = document.createElement("div");
  scroller.scrollTo = vi.fn() as never;
  return renderSlot(app.threadLists[0]!, { activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: scroller }, { sidebarThreads: state(threads), rpc, sdk });
}
async function open(threadId: string, threads: Thread[], sdk: any) {
  const app = await loadPluginApp(() => import("../app"));
  return renderSlot(app.threadHeaderTitles[0]!, { threadId, projectId: "p1", environment: null }, { sidebarThreads: state(threads), rpc, sdk });
}
const focused = (on: boolean) => vi.spyOn(document, "hasFocus").mockReturnValue(on);

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  localStorage.setItem("bb-plugin-workspace-ui:help", "false");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("an unread agent is news of its main chat, unless somebody still works", () => {
  const main = thread("main");
  expect(stateOf(agent("a", unread))).toBe("fresh");
  expect(isNews(main, [agent("a", unread)])).toBe(true);
  expect(isNews(main, [agent("a", { ...unread, status: "error" })])).toBe(true);
  // A failure seen already is no news, and neither is a team still at work.
  expect(isNews(main, [agent("a", { status: "error" })])).toBe(false);
  expect(isNews(main, [agent("a", unread), agent("b", { status: "active" })])).toBe(false);
  expect(isNews(thread("main", { status: "active" }), [agent("a", unread)])).toBe(false);
  // The main chat was not told: the agent's own chat has to be opened.
  const quiet = [agent("a", { ...unread, parentNotifications: "off" }), agent("b", { ...unread, parentNotifications: "stuck" })];
  expect(isNews(main, quiet)).toBe(false);
  expect(untold(quiet).map((t) => t.id)).toEqual(["a", "b"]);
  expect(untold([agent("c", { ...unread, parentNotifications: "stuck", status: "error" })])).toEqual([]);
});

test("what is read with the main chat: only what it was told of, and never what was marked by hand", () => {
  const agents = [
    agent("told", unread), agent("failed", { ...unread, status: "error" }), agent("quiet", { ...unread, parentNotifications: "off" }),
    agent("byhand", { ...unread, lastReadAt: null }), agent("busy", { ...unread, status: "active" }), agent("asks", { ...unread, hasPendingInteraction: true }), agent("seen"),
  ];
  expect(readWith(thread("main"), agents).map((t) => t.id)).toEqual(["told", "failed"]);
  expect(readWith(thread("main", unread), agents)).toEqual([]);
});

test("the start page opens the chat that has the answer", () => {
  const faces = dress(projects, {});
  const of = (...agents: Thread[]) => {
    const [item] = itemsOf([thread("main"), ...agents], faces, null, Date.now());
    return [item!.lane, item!.target.id, item!.words];
  };
  expect(of(agent("a", unread), agent("b", unread))).toEqual(["news", "main", "Новое у агентов: 2"]);
  expect(of(agent("a", { ...unread, parentNotifications: "off" }))).toEqual(["news", "a", "Новое у агентов: 1"]);
  // Marked as unread by hand: its own chat is what the user wanted to come back to.
  expect(of(agent("a", { ...unread, lastReadAt: null }))).toEqual(["news", "a", "Новое у агентов: 1"]);
  expect(of(agent("a"))[0]).toBe("done");
});

test("the list says which chat keeps the dot on bb's icon, and one click puts it out", async () => {
  const { read, sdk } = marks();
  const ui = await list([thread("main"), agent("a", unread), agent("b", unread), agent("c"), thread("other"), thread("gone", { ...unread, isArchived: true }), thread("hidden", { ...unread, isHidden: true })], sdk);
  const news = ui.getByText("Новые ответы").closest("section")!;
  expect(within(news).getAllByRole("link").map((a) => a.title)).toEqual(["main"]);
  within(news).getByText("Новое у агентов: 2");
  expect(ui.queryByText("Ждёт вас")).toBeNull();
  fireEvent.click(within(news).getByRole("button", { name: "Отметить всё прочитанным" }));
  expect(read).toEqual(["a", "b"]);
});

test("while a team works its unread chats are no news, but the menu still clears them", async () => {
  const { read, sdk } = marks();
  const ui = await list([thread("main"), agent("a", unread), agent("b", { status: "active" })], sdk);
  expect(ui.queryByText("Новые ответы")).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "Группы, вид и подсказки" }));
  fireEvent.click(ui.getByRole("menuitem", { name: "Отметить всё прочитанным" }));
  expect(read).toEqual(["a"]);
  ui.unmount();
  const clean = await list([thread("main"), agent("a")]);
  fireEvent.click(clean.getByRole("button", { name: "Группы, вид и подсказки" }));
  expect(clean.queryByRole("menuitem", { name: "Отметить всё прочитанным" })).toBeNull();
});

test("an open main chat reads its agents, of every depth, once and only before the user's eyes", async () => {
  const { read, sdk } = marks();
  const threads = [thread("main"), agent("a", unread), agent("deep", { ...unread, parentThreadId: "a" }), agent("else", { ...unread, parentThreadId: "other" }), thread("other")];
  const eyes = focused(false);
  const ui = await open("main", threads, sdk);
  expect(read).toEqual([]);
  eyes.mockReturnValue(true);
  fireEvent.focus(window);
  expect(read).toEqual(["a", "deep"]);
  fireEvent.focus(window);
  expect(read).toHaveLength(2);
  ui.unmount();
  // From inside an agent's chat nobody has read what the others said.
  const other = marks();
  await open("deep", threads, other.sdk);
  expect(other.read).toEqual([]);
});

test("a tree with unread agents keeps them in sight inside the main chat", () => {
  const tree = buildTree([thread("main"), agent("a", unread)]);
  expect(tree.children.get("main")!.map(stateOf)).toEqual(["fresh"]);
});
