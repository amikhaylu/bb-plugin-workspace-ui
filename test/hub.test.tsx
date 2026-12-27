// @vitest-environment jsdom
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { setPick } from "../follow";
import { COLORS } from "../colors";
import { plain } from "../said";
import { LOOKS } from "../mini";
import { readScene } from "../scene";

const projects = [
  { id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" },
  { id: "me", name: "Personal", isPersonal: true, href: "", settingsHref: "" },
];
const board = { groups: [{ id: "g1", name: "Job", projects: ["p1"] }], loose: ["me"] };
const chat = (id: string, more = {}) => ({
  id, projectId: "p1", title: id, displayTitle: id, parentThreadId: null, status: "idle", queuedWork: "none", hasPendingInteraction: false,
  activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 }, indicator: "none", isPinned: false, isArchived: false, isHidden: false,
  environment: null, createdAt: Date.now() - 6e5, latestAttentionAt: Date.now() - 6e5, experimental_statusChangedAt: 0, ...more,
});

const saved: any[] = [];
/** The board at a path, or "settings": the plugin's page in bb's settings. */
async function page(subPath: string) {
  const app = await loadPluginApp(() => import("../app"));
  const slot = subPath === "settings" ? app.settingsSections[0]! : app.navPanels.find((p) => p.id === "workspace")!;
  return renderSlot(slot as any, (subPath === "settings" ? {} : { subPath }) as any, {
    sidebarThreads: { status: "ready", threads: [chat("Old"), chat("Asks", { hasPendingInteraction: true, latestAttentionAt: Date.now() })] as any, projects, sections: [] },
    rpc: {
      looks_get: () => ({}),
      looks_set: (input: any) => (saved.push(input), { [input.projectId]: input.look }),
      board_get: () => board,
      board_set: (next: any) => (saved.push(next), next),
      helper_get: () => ({ threadId: null }),
      router_get: () => ({ on: false, models: {} }),
      router_catalog: () => [{ id: "x", name: "Provider", models: [], limits: [{ model: null, used: 81.6, resetsAt: null }] }],
    } as any,
  });
}
beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  saved.length = 0;
});
afterEach(cleanup);
const stored = (key: string) => JSON.parse(localStorage.getItem(`bb-plugin-workspace-ui:${key}`)!);

test("the board lays chats out by project, and one project by what they need", async () => {
  const ui = await page("");
  await ui.findByRole("region", { name: "Job" });
  const column = ui.getByRole("region", { name: "alpha" });
  const cards = () => [...column.querySelectorAll("button.ws-card")].map((b) => (b as HTMLElement).title);
  // What waits is on top, whatever its age.
  expect(cards()).toEqual(["Asks", "Old"]);
  expect(ui.getByRole("region", { name: "Job" }).contains(column)).toBe(true);
  cleanup();
  const one = await page("p/p1");
  const lane = await one.findByRole("region", { name: "Ждёт вас" });
  expect(lane.querySelector("button.ws-card")!.getAttribute("title")).toBe("Asks");
  expect(one.getByRole("region", { name: "Готово" }).textContent).toContain("Old");
});

test("a card opens its chat beside the board, and the list view is remembered", async () => {
  const ui = await page("");
  await ui.findByRole("region", { name: "Job" });
  fireEvent.click(ui.getByTitle("Asks"));
  expect(ui.getByRole("complementary", { name: "Чат: Asks" }).textContent).toContain("ThreadChat");
  ui.getByRole("region", { name: "alpha" });
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(ui.queryByRole("complementary")).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "Список" }));
  expect(stored("board-view")).toBe("list");
  fireEvent.click(ui.getByTitle("Old"));
  ui.getByRole("complementary", { name: "Чат: Old" });
});

test("the board is out of bb's bar, and settings lie in bb's own", async () => {
  const app = await loadPluginApp(() => import("../app"));
  expect(app.navPanels.filter((p) => !p.experimental_hideFromNavigation).map((p) => p.id)).toEqual(["agents", "results"]);
  const ui = await page("");
  await ui.findByRole("region", { name: "Job" });
  fireEvent.click(ui.getByRole("button", { name: "Настройки" }));
  expect(JSON.stringify(ui.inspection)).toMatch(/settings/i);
});

test("a glimpse of an answer is plain words", () => {
  expect(plain("## Готово\n\n| a | b |\n|---|---|\n\n1. Поправил `x.ts`, см. [файл](/a/b)\n```js\ncode\n```\n**Всё**")).toBe("Готово Поправил x.ts, см. файл Всё");
});

test("a group's colour fills its whole plate", async () => {
  board.groups[0] = { ...board.groups[0]!, look: { color: 1 } } as any;
  const ui = await page("");
  const plate = await ui.findByRole("region", { name: "Job" });
  expect(plate.className).toContain("ws-group");
  expect(plate.style.getPropertyValue("--ws-group")).toBe(COLORS[1]);
  board.groups[0] = { id: "g1", name: "Job", projects: ["p1"] };
});

test("a ready-made look is one click, and the examples switch things", async () => {
  const ui = await page("settings");
  for (const [, look] of LOOKS) expect(readScene(look)).toEqual(look);
  fireEvent.click(ui.getByRole("button", { name: "Океан" }));
  expect(stored("scene")).toEqual(LOOKS.find(([name]) => name === "Океан")![1]);
  expect(ui.getByRole("button", { name: "Океан" }).getAttribute("aria-pressed")).toBe("true");
  // Colours that blend are there for the glass only, and bb's own look has none.
  expect(ui.queryByText("Переливы")).toBeNull();
  fireEvent.click(ui.getByRole("radio", { name: /^Стекло/ }));
  expect(stored("material")).toBe("glass");
  expect(ui.getAllByText("Переливы")).toHaveLength(2);
  fireEvent.click(ui.getByRole("radio", { name: "С моделью" }));
  expect(stored("rows-full")).toBe(true);
  fireEvent.click(ui.getAllByRole("radio", { name: "Как в bb" })[0]!);
  expect(ui.queryByText("Готовые цвета")).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "Сбросить вид" }));
  expect([stored("material"), stored("rows-full")]).toEqual(["air", false]);
  expect(ui.getByRole("button", { name: "Как у проекта" }).getAttribute("aria-pressed")).toBe("true");
});

test("projects, groups and the helper are named from one list", async () => {
  const ui = await page("settings");
  const rename = async (row: RegExp, name: string) => {
    fireEvent.click(await ui.findByRole("button", { name: row }));
    const field = ui.getByLabelText("Название");
    fireEvent.change(field, { target: { value: name } });
    fireEvent.blur(field);
  };
  await rename(/Личное/, "Дом");
  await waitFor(() => expect(saved).toContainEqual({ projectId: "me", look: { name: "Дом" } }));
  await rename(/Помощник/, "Гид");
  await waitFor(() => expect(saved).toContainEqual({ projectId: "helper", look: { name: "Гид" } }));
  await rename(/Группа проектов/, "Работа");
  await waitFor(() => expect(saved.some((s) => s.groups?.[0].name === "Работа")).toBe(true));
});

test("English is English everywhere on the page", async () => {
  setPick("en");
  for (const path of ["", "settings"]) {
    const ui = await page(path);
    await ui.findByRole("region", { name: path ? "Your own color" : "Job" });
    const text = [ui.container.textContent, ...[...ui.container.querySelectorAll("[aria-label], [title], [placeholder]")].flatMap((e) => ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a)))].join(" ");
    expect(text.replace(/Русский|Українська/g, "")).not.toMatch(/[А-Яа-яЁё]/);
    cleanup();
  }
});

test("a star is asked for once it is due, and the answer is kept", async () => {
  const { StarCard } = await import("../star");
  const said: string[] = [];
  const opened: string[] = [];
  const app = { component: StarCard } as any;
  const show = (due: boolean) => renderSlot(app, {} as any, { rpc: { star_get: () => ({ due }), star_set: (what: string) => (said.push(what), null) } as any, navigate: { openUrl: (url: string) => (opened.push(url), true) } } as any);
  const early = show(false);
  await new Promise((r) => setTimeout(r, 20));
  expect(early.queryByRole("button")).toBeNull();
  early.unmount();
  const ui = show(true);
  fireEvent.click(await ui.findByRole("button", { name: "Позже" }));
  await waitFor(() => expect(said).toEqual(["later"]));
  expect(ui.queryByRole("button")).toBeNull();
});
