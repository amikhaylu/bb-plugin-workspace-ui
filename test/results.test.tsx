// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forget } from "../crewdata";
import { setPick } from "../follow";
import type { Found } from "../made";
import type { Thread } from "../model";
import { dayName, forgetResults, inTheme, joined, named, partsOf } from "../results";

const NOW = Date.now();
const thread = (id: string, title: string, more: Partial<Thread> = {}): Thread =>
  ({
    id, projectId: "p1", title, titleFallback: null, displayTitle: title, parentThreadId: null, parentNotifications: "auto", providerId: "claude-code",
    status: "idle", queuedWork: "none", hasPendingInteraction: false, activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "none", isPinned: false, isArchived: false, isHidden: false, href: `/threads/${id}`, environment: { id: "e1", branchName: "draft", isWorktree: false }, host: { id: "h1", name: "Mac" },
    createdAt: 0, latestAttentionAt: NOW, experimental_statusChangedAt: 0, ...more,
  }) as Thread;
const file = (id: string, kind: Found["kind"], name: string, more: Partial<Found> = {}): Found => ({ id, kind, name, path: `/work/${name}`, label: "", size: 2_500_000, at: NOW, threads: ["main"], ...more });

const THREADS = [thread("main", "Новый экран"), thread("d", "Дизайнер: обложка", { parentThreadId: "main" }), thread("x", "Другое", { projectId: "p2" })];
const FILES = [
  file("a", "image", "cover_final.png", { label: "Обложка", threads: ["d", "main"] }),
  file("b", "video", "clip.mp4"),
  file("c", "image", "draft.png", { threads: ["d"] }),
  file("e", "archive", "all.zip", { at: NOW - 86_400_000 }),
  file("f", "image", "other.png", { threads: ["x"] }),
];
const asked: string[][] = [];
const revealed: unknown[] = [];
const stars = new Set<string>();
const options = {
  sidebarThreads: { status: "ready" as const, threads: THREADS, projects: [{ id: "p1", name: "Магазин" }, { id: "p2", name: "Реклама" }].map((p) => ({ ...p, isPersonal: false, href: "", settingsHref: "" })), sections: [] },
  rpc: {
    looks_get: () => ({}), roles_get: () => ({}),
    crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, ""])),
    results: ({ threadIds }: any) => (asked.push(threadIds), FILES.filter((f) => f.threads.some((id) => threadIds.includes(id)))),
    stars_get: () => [...stars],
    stars_set: ({ id, on }: any) => (on ? stars.add(id) : stars.delete(id), [...stars]),
    file_reveal: (ask: unknown) => (revealed.push(ask), { ok: true }),
  } as any,
};

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  forget();
  forgetResults();
  asked.length = revealed.length = 0;
  stars.clear();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
});
afterEach(cleanup);

async function tab(more: object = {}) {
  const app = await loadPluginApp(() => import("../app"));
  const slot = (app as any).experimentalTabs?.find((t: any) => t.id === "results") ?? (app as any).tabs?.find((t: any) => t.id === "results");
  return renderSlot(slot, { threadId: "main", projectId: "p1" } as any, { ...options, ...more } as any);
}
async function page() {
  const app = await loadPluginApp(() => import("../app"));
  return renderSlot(app.navPanels.find((p) => p.id === "results")! as any, { subPath: "" } as any, options as any);
}
const tiles = (ui: Awaited<ReturnType<typeof tab>>) => ui.getAllByRole("listitem").map((li) => li.querySelector("button > span.line-clamp-2")?.textContent);

test("a chat shows every file, one kind of them, and without its agents' drafts on request", async () => {
  const ui = await tab();
  await ui.findByText("Обложка");
  expect(asked[0]!.sort()).toEqual(["d", "main"]);
  expect(tiles(ui)).toEqual(["Обложка", "clip", "draft", "all"]);
  expect(ui.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Сегодня", "Вчера"]);
  expect(ui.getAllByText("Дизайнер")).toHaveLength(2);
  expect(ui.getByRole("button", { name: /^Все файлы 4/ }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(ui.getByRole("button", { name: /^Картинки 2/ }));
  expect(tiles(ui)).toEqual(["Обложка", "draft"]);
  fireEvent.click(ui.getByRole("checkbox", { name: "Скрыть рабочие файлы агентов" }));
  expect(tiles(ui)).toEqual(["Обложка"]);
  fireEvent.click(ui.getByRole("button", { name: /^Все файлы 3/ }));
  expect(tiles(ui)).toEqual(["Обложка", "clip", "all"]);
});

test("a marked file has a place of its own, and a film moves under the pointer", async () => {
  const ui = await tab();
  const card = (await ui.findByText("clip")).closest("li")!;
  expect(ui.queryByRole("button", { name: /^Избранное/ })).toBeNull();
  fireEvent.click(within(card).getByRole("button", { name: "В избранное" }));
  fireEvent.click(await ui.findByRole("button", { name: /^Избранное 1/ }));
  expect(tiles(ui)).toEqual(["clip"]);
  await waitFor(() => expect([...stars]).toEqual(["b"]));
  fireEvent.pointerEnter(ui.getByRole("listitem"), { pointerType: "mouse" });
  expect(ui.container.querySelector("li video")!.getAttribute("src")).toContain("id=b");
  fireEvent.pointerLeave(ui.getByRole("listitem"));
  expect(ui.container.querySelector("li video")).toBeNull();
  // The last mark taken away leads back to all files.
  fireEvent.click(within(ui.getByRole("listitem")).getByRole("button", { name: "В избранное" }));
  expect(tiles(ui)).toHaveLength(4);
});

test("a file opens large, and the arrows lead to its neighbours", async () => {
  const ui = await tab();
  fireEvent.click((await ui.findByText("Обложка")).closest("button")!);
  const box = () => within(ui.container.querySelector("dialog")!);
  box().getByText("1 из 4");
  expect(ui.container.querySelector("dialog img")!.getAttribute("src")).toBe(`/api/v1/plugins/workspace-ui/http/result?id=a&v=${NOW}`);
  fireEvent.keyDown(box().getByText("1 из 4"), { key: "ArrowRight" });
  box().getByText("2 из 4");
  // A player uses the arrows for its own time.
  fireEvent.keyDown(ui.container.querySelector("dialog video")!, { key: "ArrowRight" });
  box().getByText("2 из 4");
  fireEvent.click(box().getByRole("button", { name: "Показать в папке" }));
  await waitFor(() => expect(revealed).toEqual([{ path: "/work/clip.mp4", threadId: "main", attachedTo: null }]));
  expect(box().getByRole("link", { name: "Скачать" }).getAttribute("href")).toMatch(/&save=1$/);
  fireEvent.click(box().getByRole("button", { name: "Закрыть" }));
  expect(ui.container.querySelector("dialog")).toBeNull();
});

test("a text is read in place", async () => {
  FILES.push(file("m", "doc", "plan.md"));
  vi.stubGlobal("fetch", async () => new Response("# План работ"));
  try {
    const ui = await tab();
    fireEvent.click((await ui.findByText("plan")).closest("button")!);
    await waitFor(() => expect(ui.container.querySelector("dialog .ws-read")!.textContent).toContain("План работ"));
  } finally {
    vi.unstubAllGlobals();
    FILES.pop();
  }
});

test("the page gathers all projects and can show one", async () => {
  const ui = await page();
  await ui.findByText("other");
  expect(tiles(ui)).toHaveLength(5);
  fireEvent.click(ui.getByRole("button", { name: "Все проекты" }));
  expect(ui.getAllByRole("menuitemradio").map((e) => e.lastElementChild!.textContent)).toEqual(["5", "4", "1"]);
  fireEvent.click(ui.getByRole("menuitemradio", { name: /Реклама/ }));
  expect(tiles(ui)).toEqual(["other"]);
  fireEvent.click(ui.getByRole("button", { name: /Реклама/ }));
  fireEvent.click(ui.getByRole("menuitemradio", { name: /Все проекты/ }));
  expect(tiles(ui)).toHaveLength(5);
});

test("many chats are asked about in portions, and only the changed one again", () => {
  const many = Array.from({ length: 230 }, (_, i) => thread(`t${String(i).padStart(3, "0")}`, "x", { createdAt: i }));
  const parts = partsOf(many);
  expect(parts.map((p) => p.key.split(",").length)).toEqual([30, 100, 100]);
  const later = partsOf([...many.slice(0, 5), { ...many[5]!, latestAttentionAt: NOW + 1 }, ...many.slice(6), thread("new", "x", { createdAt: 999 })]);
  expect(later.map((p, i) => p.key === parts[i]!.key && p.version === parts[i]!.version)).toEqual([false, true, false]);
  // Newest portion first: the older one named the file first.
  expect(joined([[file("a", "image", "a.png", { threads: ["late"], at: 5 })], [file("a", "image", "a.png", { threads: ["early"], at: 5 }), file("b", "image", "b.png", { at: 9 })]]).map((f) => [f.id, f.threads])).toEqual([["b", ["main"]], ["a", ["early", "late"]]]);
});

test("the tab is there only for a chat that made something", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const slot = (app as any).experimentalTabs?.find((t: any) => t.id === "results") ?? (app as any).tabs?.find((t: any) => t.id === "results");
  const Sees = ({ threadId }: { threadId: string }) => <i>{slot.useVisible({ threadId }) ? "есть" : "нет"}</i>;
  const full = renderSlot({ component: Sees } as any, { threadId: "main" } as any, options as any);
  await full.findByText("есть");
  cleanup();
  const empty = renderSlot({ component: Sees } as any, { threadId: "x" } as any, { ...options, rpc: { ...options.rpc, results: () => [] } } as any);
  await empty.findByText("нет");
});

test("days have names, and files of one name are told apart by folder", () => {
  expect([dayName(NOW, NOW), dayName(NOW - 86_400_000, NOW), dayName(Date.UTC(2025, 2, 3, 12), Date.UTC(2026, 2, 3, 12))]).toEqual(["Сегодня", "Вчера", "3 марта 2025 г."]);
  expect(named([file("1", "image", "a.png", { path: "/x/ru/a.png" }), file("2", "image", "a.png", { path: "/x/en/a.png" }), file("3", "image", "b.png")]).map((f) => f.label)).toEqual(["a (ru)", "a (en)", ""]);
});

test("a page made for a chat gets bb's colours, a page of its own stays as it is", () => {
  document.documentElement.style.setProperty("--foreground", "red");
  expect(inTheme('<!doctype html><p style="color:var(--foreground)">x</p>')).toMatch(/^<!doctype html><style>:root\{.*--foreground:red;/);
  const own = "<style>:root{--foreground:#111}p{color:var(--foreground)}</style><p>x</p>";
  expect(inTheme(own)).toBe(own);
});

test("the start page shows what the chats told about last", async () => {
  const { FreshResults } = await import("../results");
  const ui = renderSlot({ component: FreshResults } as any, {} as any, options as any);
  await ui.findByText("Обложка");
  // Working files of agents stay on the page of results.
  expect(tiles(ui)).toEqual(["Обложка", "clip", "all", "other"]);
  fireEvent.click(ui.getByRole("button", { name: "Все результаты" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("results");
});

test("agents of all chats can stand in one list, or of one project", async () => {
  const app = await loadPluginApp(() => import("../app"));
  const threads = [...THREADS, thread("y", "Тестировщик: проверка оплаты", { parentThreadId: "x", projectId: "p2" })];
  const ui = renderSlot(app.navPanels.find((p) => p.id === "agents")! as any, { subPath: "" } as any, { ...options, sidebarThreads: { ...options.sidebarThreads, threads }, rpc: { ...options.rpc, crew_models: () => ({}), crew_pulse: () => ({}), router_get: () => ({ on: false, models: {} }), router_used: () => ({}), router_catalog: () => [] }, sdk: { threads: { defaultExecutionOptions: async () => null } } } as any);
  expect(ui.getByRole("button", { name: "По чатам" }).getAttribute("aria-pressed")).toBe("true");
  expect(ui.getAllByRole("heading", { level: 3 }).filter((h) => /Новый экран|Другое/.test(h.textContent!))).toHaveLength(2);
  fireEvent.click(ui.getByRole("button", { name: "Все вместе" }));
  const all = within(ui.getByRole("region", { name: "Все вместе" }));
  all.getByText("обложка", { exact: false });
  all.getByText("проверка оплаты", { exact: false });
  all.getByText("Другое");
  fireEvent.click(ui.getByRole("button", { name: "Все проекты" }));
  fireEvent.click(ui.getByRole("menuitemradio", { name: /Реклама/ }));
  expect(all.queryByText("обложка", { exact: false })).toBeNull();
  all.getByText("проверка оплаты", { exact: false });
});
