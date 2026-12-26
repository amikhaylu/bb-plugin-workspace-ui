// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forget } from "../crewdata";
import { setPick } from "../follow";
import type { Found } from "../made";
import type { Thread } from "../model";
import { dayName, forgetResults, inTheme, named } from "../results";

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
const options = {
  sidebarThreads: { status: "ready" as const, threads: THREADS, projects: [{ id: "p1", name: "Магазин" }, { id: "p2", name: "Реклама" }].map((p) => ({ ...p, isPersonal: false, href: "", settingsHref: "" })), sections: [] },
  rpc: {
    looks_get: () => ({}), roles_get: () => ({}),
    crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, ""])),
    results: ({ threadIds }: any) => (asked.push(threadIds), FILES.filter((f) => f.threads.some((id) => threadIds.includes(id)))),
    file_reveal: (ask: unknown) => (revealed.push(ask), { ok: true }),
  } as any,
};

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  forget();
  forgetResults();
  asked.length = revealed.length = 0;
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

test("a chat shows what it told the user about, and its agents' drafts on request", async () => {
  const ui = await tab();
  await ui.findByText("Обложка");
  expect(asked[0]!.sort()).toEqual(["d", "main"]);
  expect(tiles(ui)).toEqual(["Обложка", "clip", "all"]);
  expect(ui.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Сегодня", "Вчера"]);
  ui.getByText("Дизайнер");
  fireEvent.click(ui.getByRole("button", { name: /^Всё 4/ }));
  expect(tiles(ui)).toEqual(["Обложка", "clip", "draft", "all"]);
  fireEvent.click(ui.getByRole("button", { name: /^Картинки 2/ }));
  expect(tiles(ui)).toEqual(["Обложка", "draft"]);
});

test("a file opens large, and the arrows lead to its neighbours", async () => {
  const ui = await tab();
  fireEvent.click((await ui.findByText("Обложка")).closest("button")!);
  const box = () => within(ui.container.querySelector("dialog")!);
  box().getByText("1 из 3");
  expect(ui.container.querySelector("dialog img")!.getAttribute("src")).toBe(`/api/v1/plugins/workspace-ui/http/result?id=a&v=${NOW}`);
  fireEvent.keyDown(box().getByText("1 из 3"), { key: "ArrowRight" });
  box().getByText("2 из 3");
  // A player uses the arrows for its own time.
  fireEvent.keyDown(ui.container.querySelector("dialog video")!, { key: "ArrowRight" });
  box().getByText("2 из 3");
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
  fireEvent.click(ui.getByRole("button", { name: /Реклама$/ }));
  expect(tiles(ui)).toEqual(["other"]);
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
