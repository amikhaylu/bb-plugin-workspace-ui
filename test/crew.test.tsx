// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { forget } from "../crewdata";
import { setPick } from "../follow";
import type { Thread } from "../model";
import { forgetModels } from "../models";

const NOW = Date.now();
const HOUR = 3_600_000;
const thread = (id: string, title: string, more: Partial<Thread> = {}): Thread =>
  ({
    id, projectId: "p1", title, titleFallback: null, displayTitle: title, parentThreadId: null, parentNotifications: "auto", providerId: "claude-code",
    status: "idle", queuedWork: "none", hasPendingInteraction: false, activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    indicator: "none", isPinned: false, isArchived: false, isHidden: false, href: `/threads/${id}`, environment: { id: "e1", branchName: "draft", isWorktree: false },
    createdAt: 0, latestAttentionAt: NOW - HOUR, experimental_statusChangedAt: 0, ...more,
  }) as Thread;
const agent = (id: string, title: string, more: Partial<Thread> = {}) => thread(id, title, { parentThreadId: "main", ...more });
const working = { status: "active" } as Partial<Thread>;

const step = (kind: string, what: string, live = false) => ({ id: `${kind}:${what}`, kind, what, at: NOW - 60_000, live });
const saved: unknown[] = [];
const asked: string[][] = [];
const options = (threads: Thread[]) => ({
  sidebarThreads: { status: "ready" as const, threads, projects: [{ id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" }], sections: [] },
  rpc: {
    looks_get: () => ({}),
    roles_get: () => ({}),
    roles_set: (next: unknown) => (saved.push(next), {}),
    crew_tasks: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, id === "plain" ? "Ты тестировщик. Проверь оплату." : ""])),
    crew_models: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, "claude-opus-5-6"])),
    crew_pulse: ({ threadIds }: any) => (asked.push(threadIds), Object.fromEntries(threadIds.map((id: string) => [id, { steps: [step("edit", `${id}.ts`, true), step("say", `Говорит ${id}`)], todos: { done: 3, total: 5, now: "Проверить" } }]))),
  } as any,
  sdk: { threads: { output: async ({ threadId }: any) => ({ output: `Ответ ${threadId}` }), defaultExecutionOptions: async () => ({ model: "claude-opus-5-6", reasoningLevel: "medium", permissionMode: "full", serviceTier: "default" }) } } as any,
});

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  localStorage.setItem("bb-plugin-workspace-ui:help", "false");
  forget();
  forgetModels();
  saved.length = asked.length = 0;
});
afterEach(cleanup);

async function tab(threads: Thread[]) {
  const app = await loadPluginApp(() => import("../app"));
  const slot = (app as any).experimentalTabs?.find((t: any) => t.id === "team") ?? (app as any).tabs?.find((t: any) => t.id === "team");
  return renderSlot(slot, { threadId: "main", projectId: "p1" } as any, options(threads) as any);
}
async function card(threads: Thread[], threadId = "main", opens = true) {
  const app = await loadPluginApp(() => import("../app"));
  const team = app.composerCustomizations.find((c) => c.id === "team")!.banners![0]!;
  return renderSlot(team as any, {} as any, { context: { threadId, projectId: "p1" }, ...options(threads), experimental_panel: { openTab: () => opens } } as any);
}

test("the team shows who each agent is, what it does now and how far it is", async () => {
  const ui = await tab([thread("main", "Main"), agent("b", "Бэкендер: API корзины", working), agent("plain", "Оплата")]);
  // Two counts, not "1 of 2": that would read as a queue.
  ui.getByText("1 в работе");
  ui.getByText("закончили: 1");
  const live = (await ui.findByText("Работают сейчас")).closest("section")!;
  within(live).getByText("Бэкендер");
  within(live).getByText("API корзины");
  await within(live).findByText("Говорит b");
  within(live).getByText("Правит файлы: b.ts");
  within(live).getByText("3 из 5");
  // Opened, the same step still goes on: it is not told as done.
  fireEvent.click(within(live).getByText("API корзины"));
  await within(live).findByText("Ход работы");
  expect(within(live).queryByText(/Поправил файлы/)).toBeNull();
  // No role in the title: the first task tells it.
  const done = ui.getByText("Закончили").closest("section")!;
  within(done).getByText("Тестировщик");
  within(done).getByText("Оплата");
  // Only those at work are asked again and again.
  expect([...new Set(asked.flat())]).toEqual(["b"]);
});

test("an opened agent tells its task, its way and its answer, and the user corrects who it is", async () => {
  const ui = await tab([thread("main", "Main"), agent("plain", "Оплата"), agent("b", "Бэкендер: API корзины", working)]);
  fireEvent.click((await ui.findByText("Оплата")).closest("button")!);
  ui.getByText("Ты тестировщик. Проверь оплату.");
  await ui.findByText("Ход работы");
  await ui.findByText("Говорит plain");
  await ui.findByText("Ответ plain");
  fireEvent.change(ui.getByLabelText("Кто это"), { target: { value: "analyst" } });
  expect(saved).toEqual([{ threadId: "plain", role: "analyst" }]);
  within(ui.getByRole("list", { name: "Кто есть в команде" })).getByText("Аналитик");
});

test("the team names the model of every agent and counts them", async () => {
  const model = (id: string) => (id === "b" ? "gpt-6.3-astra" : "claude-opus-5-6");
  const threads = [thread("main", "Main"), agent("b", "Бэкендер: API корзины", working), agent("c", "Дизайнер: Шапка"), agent("d", "Дизайнер: Подвал")];
  const more = options(threads);
  const own = { ...more, rpc: { ...more.rpc, crew_models: ({ threadIds }: any) => Object.fromEntries(threadIds.map((id: string) => [id, model(id)])) }, sdk: { threads: { ...more.sdk.threads, defaultExecutionOptions: async ({ threadId }: any) => ({ model: model(threadId) }) } } };
  const app = await loadPluginApp(() => import("../app"));
  const slot = (app as any).experimentalTabs?.find((t: any) => t.id === "team") ?? (app as any).tabs?.find((t: any) => t.id === "team");
  const ui = renderSlot(slot, { threadId: "main", projectId: "p1" } as any, own as any);
  const counts = await ui.findByLabelText("На каких моделях работает команда");
  await waitFor(() => expect([...counts.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Opus 5.6 2", "GPT-6.3 Astra 1"]));
  const done = ui.getByText("Закончили").closest("section")!;
  expect(within(done).getAllByText("Opus 5.6").length).toBeGreaterThanOrEqual(2);
  ui.unmount();
  const team = app.composerCustomizations.find((c) => c.id === "team")!.banners![0]!;
  const above = renderSlot(team as any, {} as any, { context: { threadId: "main", projectId: "p1" }, ...own } as any);
  fireEvent.click(above.getByText("Команда"));
  expect((await above.findByText("GPT-6.3 Astra")).closest("button")!.textContent).toContain("API корзины");
});

test("a hundred agents stay readable: counted by role, found by a word, shown in parts", async () => {
  const names = ["Бэкендер", "Фронтендер", "Тестировщик", "Дизайнер"];
  const crowd = Array.from({ length: 100 }, (_, i) => agent(`a${i}`, `${names[i % 4]}: дело ${i}`, i < 40 ? working : i === 99 ? { hasPendingInteraction: true } : {}));
  const ui = await tab([thread("main", "Main"), ...crowd]);
  await ui.findByText("Тестировщики");
  ui.getByText("40 в работе", { selector: "p > span" });
  ui.getByText("ждут ответа: 1");
  const roles = ui.getByRole("list", { name: "Кто есть в команде" });
  expect(within(roles).getAllByRole("button")).toHaveLength(4);
  const [live, done] = ["Сейчас", "Закончили"].map((name) => ui.getByText(name, { selector: "h4" }).closest("section")!);
  expect(live!.querySelectorAll("li")).toHaveLength(12);
  // The one who waits for the user is never cut off.
  expect(live!.querySelector("li")!.textContent).toContain("Дело 99");
  expect(done!.querySelectorAll("li")).toHaveLength(12);
  await waitFor(() => expect(asked.flat().length).toBeGreaterThan(0));
  expect(Math.max(...asked.map((ids) => ids.length))).toBeLessThanOrEqual(12);
  fireEvent.click(within(live!).getByText("Показать ещё: 29"));
  expect(live!.querySelectorAll("li")).toHaveLength(36);
  fireEvent.click(within(done!).getByText("Показать ещё: 47"));
  expect(done!.querySelectorAll("li")).toHaveLength(59);
  fireEvent.click(within(roles).getByText("Тестировщики"));
  expect(ui.container.textContent).toContain("Дело 2");
  expect(ui.container.textContent).not.toMatch(/Дело 99|Дело 1(?!\d)/);
  const search = ui.getByRole("searchbox", { name: "Найти агента" });
  fireEvent.change(search, { target: { value: "дело 98" } });
  expect([...ui.container.querySelectorAll("li [aria-expanded]")].map((b) => (b as HTMLElement).title)).toEqual(["Тестировщик: дело 98"]);
  fireEvent.change(search, { target: { value: "нет такого" } });
  ui.getByText("Такого агента нет");
});

test("the card in the chat opens the whole team beside it, or its page where there is no panel", async () => {
  const threads = [thread("main", "Main"), agent("b", "Бэкендер: API корзины", working), agent("t", "Тестировщик: корзина")];
  let ui = await card(threads);
  ui.getByText("1 в работе, всего 2");
  fireEvent.click(ui.getByText("Команда"));
  await ui.findByText("Говорит b");
  fireEvent.click(ui.getByText("Вся команда: 2 агента"));
  expect(JSON.stringify(ui.inspection.experimental_panelCalls)).toContain("team");
  expect(ui.inspection.navigateCalls).toHaveLength(0);
  fireEvent.click(ui.getByText("Бэкендер"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain('"b"');
  ui.unmount();
  ui = await card(threads, "main", false);
  fireEvent.click(await ui.findByText("Вся команда: 2 агента"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("agents");
});

test("a team with a question is not one that has finished", async () => {
  const ui = await card([thread("main", "Main"), agent("a", "Дизайнер: иконки", { hasPendingInteraction: true })]);
  expect(ui.container.textContent).toContain("Вопрос у агента: 1");
  expect(ui.container.textContent).not.toContain("все закончили");
});
