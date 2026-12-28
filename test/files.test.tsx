// @vitest-environment jsdom
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setPick } from "../follow";
import { EMPTY } from "../board";
import { findFiles, touchedDirs, treeOf, type Dir } from "../tree";

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
});
afterEach(cleanup);

const lines = (dir: Dir, depth = 0): string[] => [...dir.dirs.flatMap((d) => [" ".repeat(depth) + d.name + "/", ...lines(d, depth + 1)]), ...dir.files.map((f) => " ".repeat(depth) + f.name)];

test("folders come first, numbers count, and folders that hold only a folder are one line", () => {
  expect(lines(treeOf(["b.ts", "src/item-10.ts", "src/item-2.ts", "a/b/c/one.ts", "a/b/c/d/two.ts", "A.md", "src/ui/x.ts"]))).toEqual([
    "a/b/c/", " d/", "  two.ts", " one.ts", "src/", " ui/", "  x.ts", " item-2.ts", " item-10.ts", "A.md", "b.ts",
  ]);
  expect(lines(treeOf([]))).toEqual([]);
  // What lies in the folder itself is never drawn into one of its folders.
  expect(lines(treeOf(["only/here.ts"]))).toEqual(["only/", " here.ts"]);
  // Names of an object's own things are names like any other.
  expect(lines(treeOf(["constructor/__proto__.ts"]))).toEqual(["constructor/", " __proto__.ts"]);
});

test("a big project is drawn at once", () => {
  const paths = Array.from({ length: 20_000 }, (_, i) => `d${i % 40}/e${i % 700}/f${i}.ts`);
  const from = performance.now();
  treeOf(paths);
  findFiles(paths, "f1999", 200);
  expect(performance.now() - from).toBeLessThan(1_000);
});

test("search looks at names first, and changes are seen from outside a folder", () => {
  const paths = ["cart/index.ts", "src/my-cart.ts", "src/cart.ts", "README.md"];
  expect(findFiles(paths, "CART", 10)).toEqual(["src/cart.ts", "src/my-cart.ts", "cart/index.ts"]);
  expect(findFiles(paths, "cart index", 10)).toEqual(["cart/index.ts"]);
  expect(findFiles(paths, "cart", 1)).toHaveLength(1);
  expect(findFiles(paths, "  ", 10)).toEqual([]);
  expect([...touchedDirs([{ path: "a/b/c.ts", mark: "new", added: 1, removed: 0 }])]).toEqual(["a/b", "a"]);
});

const environment = { id: "e1", name: null, branchName: "draft", path: "/x", isWorktree: true, providerId: null, workspaceDisplayKind: null };
const thread = (more: object = {}) => ({
  id: "main", projectId: "p1", title: "Main", titleFallback: null, displayTitle: "Main", parentThreadId: null, lifecycleOwnerThreadId: null, sourceThreadId: null, sectionId: null,
  providerId: "claude-code", status: "idle", runtimeStatus: "idle", queuedWork: "none", hasPendingInteraction: false, activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
  indicator: "none", isUnread: false, isPinned: false, isArchived: false, href: "/threads/main", isHidden: false, environment, experimental_workEnvironmentIds: [], host: null,
  createdAt: 1, updatedAt: 0, latestAttentionAt: 1, experimental_statusChangedAt: 0, ...more,
});
const PATHS = ["src/ui/Button.tsx", "src/app.tsx", "src/new.ts", "README.md"];
const GIT = [
  { path: "src/new.ts", changeKind: "added", additions: 4, deletions: 0, origin: "untracked" },
  { path: "src/ui/Button.tsx", changeKind: "modified", additions: 2, deletions: 1, origin: "tracked" },
  { path: "old.md", changeKind: "deleted", additions: 0, deletions: 9, origin: "tracked" },
];

/** Every chat of these tests has a folder of its own: which folders stand open is remembered. */
let copies = 0;
async function side({ active = "main" as string | null, threads = [thread({ environment: { ...environment, id: `e${++copies}` } })], git = (_: any): unknown => ({ outcome: "available", files: GIT }), paths = async () => ({ paths: PATHS.map((path) => ({ path })), truncated: false }) as unknown, door = true } = {}) {
  localStorage.setItem("bb-plugin-workspace-ui:side", '"files"');
  const app = await loadPluginApp(() => import("../app"));
  const asked: any[] = [];
  const common = {
    openFilePreview: () => true,
    sidebarThreads: { status: "ready", threads, projects: [{ id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" }], sections: [] },
    sdk: { environments: { paths }, plugins: { callRpc: async ({ method, input, outputSchema }: any) => (method === "files" ? (asked.push(input.target), outputSchema.parse(await git(input.target))) : { plugins: [] }) } },
    rpc: {
      looks_get: () => ({}), looks_pin: () => ({}), board_get: () => EMPTY, helper_get: () => ({ threadId: null }), helper_open: () => ({ threadId: "help" }), font_get: () => ({ latin: "", cyrillic: "" }),
      file_reveal: () => ({ ok: false }),
      status: ({ keys }: any) => Object.fromEntries(keys.map((k: string) => [k, { outcome: "available", workspace: { workingTree: { fileCount: 3 }, branch: { currentBranch: "draft", defaultBranch: "main" }, mergeBase: { aheadCount: 0 } } }])),
    },
  } as any;
  const header = door && active ? renderSlot(app.threadHeaderTitles[0]!, { threadId: active, projectId: "p1", environment: null } as any, common) : null;
  const ui = renderSlot(app.threadLists[0]!, { activeThreadId: active, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: document.createElement("div") } as any, common);
  return { ui, header, asked };
}
const names = (ui: { container: HTMLElement }) => [...ui.container.querySelectorAll("[data-row]")].map((b) => b.querySelector(".truncate")?.textContent);

test("the open chat's files stand where the chats were, and a file opens beside the chat", async () => {
  const { ui, header, asked } = await side();
  await waitFor(() => expect(names(ui)).toEqual(["src", "README.md"]));
  expect(ui.getAllByText("alpha").length).toBeGreaterThan(0);
  ui.getByText("Отдельная копия, draft");
  expect(ui.container.querySelector("[data-sidebar-thread-id]")).toBeNull();
  // A copy is compared with the branch it came from.
  await waitFor(() => expect(asked.at(-1)).toEqual({ type: "all", mergeBaseBranch: "main" }));
  await waitFor(() => ui.getByText("Внутри есть изменения"));
  fireEvent.click(ui.getByText("src"));
  expect(names(ui)).toEqual(["src", "ui", "app.tsx", "new.ts", "README.md"]);
  ui.getByText("Новый файл");
  fireEvent.click(ui.getByText("app.tsx"));
  expect(JSON.stringify(header!.inspection.navigateCalls)).toContain(`{"kind":"workspace","environmentId":"e${copies}","path":"src/app.tsx"}`);
  expect(ui.container.querySelector("[data-row][aria-current]")!.textContent).toBe("app.tsx");
  // The folder can be shown on the computer, and a refusal is said aloud.
  fireEvent.click(ui.getAllByRole("button", { name: "Что можно сделать с файлом" })[0]!);
  fireEvent.click(ui.getByRole("menuitem", { name: "Показать в папке" }));
  await ui.findByText("Не удалось показать файл");
  // Arrows walk the rows and open a folder.
  const list = ui.getByText("src").closest("ul")!;
  ui.getByText("src").closest("button")!.focus();
  fireEvent.keyDown(list, { key: "ArrowDown" });
  expect(document.activeElement!.textContent).toMatch(/^ui/);
  fireEvent.keyDown(list, { key: "ArrowRight" });
  ui.getByText("Button.tsx");
  // The way back leads to the chats.
  fireEvent.click(ui.getByRole("button", { name: "Чаты" }));
  expect(ui.container.querySelector("[data-sidebar-thread-id]")).not.toBeNull();
});

test("only what has changed can be shown, and a file can be found by its name", async () => {
  const { ui } = await side();
  fireEvent.click(await ui.findByRole("button", { name: /^Изменённые/ }));
  expect(names(ui)).toEqual(["new.ts", "Button.tsx", "old.md"]);
  expect(ui.getByText("old.md").closest("button")).toHaveProperty("disabled", true);
  expect(ui.getByText("Button.tsx").closest("button")!.textContent).toBe("Button.tsxsrc/ui+2−1");
  const field = ui.getByRole("textbox", { name: "Найти файл" });
  fireEvent.change(field, { target: { value: "button" } });
  expect(names(ui)).toEqual(["Button.tsx"]);
  fireEvent.change(field, { target: { value: "nothing" } });
  ui.getByText("Такого файла нет");
  fireEvent.keyDown(field, { key: "Escape" });
  expect(names(ui)).toHaveLength(3);
});

test("a folder without git, without a chat or gone says so in plain words", async () => {
  const plain = await side({ git: () => ({ outcome: "not_applicable" }) });
  await waitFor(() => expect(names(plain.ui)).toEqual(["src", "README.md"]));
  expect(plain.ui.queryByRole("button", { name: /^Изменённые/ })).toBeNull();
  cleanup();
  const none = await side({ active: null });
  // Outside a chat the column never loses the chats and the projects.
  expect(none.ui.getByRole<HTMLButtonElement>("button", { name: "Файлы" }).disabled).toBe(true);
  expect(none.ui.container.querySelector("[data-sidebar-thread-id]")).not.toBeNull();
  cleanup();
  const gone = await side({ paths: async () => Promise.reject(new Error("gone")) });
  await gone.ui.findByText(/^Не удалось прочитать папку этого чата/);
  cleanup();
  // A chat that is not on the screen cannot open a file: that is said, not hidden.
  const shut = await side({ door: false });
  fireEvent.click(await shut.ui.findByText("README.md"));
  shut.ui.getByRole("alert");
  cleanup();
  const many = await side({ paths: async () => ({ paths: Array.from({ length: 450 }, (_, i) => ({ path: `f${i}.ts` })), truncated: true }) });
  fireEvent.click(await many.ui.findByRole("button", { name: "Ещё 250" }));
  expect(names(many.ui).filter((n) => n?.startsWith("f"))).toHaveLength(400);
  many.ui.getByText(/^Файлов очень много/);
});
