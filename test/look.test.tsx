// @vitest-environment jsdom
import { cleanup, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { setPick } from "../follow";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { emojiOf } from "../look";
import { nameBeside } from "../ui";
import { readScene, SCENE, sceneVars } from "../scene";

beforeEach(() => {
  localStorage.clear();
  setPick("ru");
  localStorage.setItem("bb-plugin-workspace-ui:help", "false");
});
afterEach(cleanup);

const projects = [
  { id: "p1", name: "alpha", isPersonal: false, href: "", settingsHref: "" },
  { id: "me", name: "Personal", isPersonal: true, href: "", settingsHref: "" },
];

async function panel(look?: object) {
  const app = await loadPluginApp(() => import("../app"));
  const boards: any[] = [], looks: any[] = [], updates: any[] = [];
  let board: any = { groups: [{ id: "w", name: "Работа", projects: ["p1"], ...(look ? { look } : {}) }], loose: ["me"] };
  const scroller = document.createElement("div");
  scroller.scrollTo = vi.fn() as never;
  const ui = renderSlot(app.threadLists[0]!, { activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: scroller }, {
    sidebarThreads: { status: "ready", threads: [], projects, sections: [] },
    rpc: {
      looks_get: () => ({}), looks_pin: () => ({}), board_get: () => board,
      board_set: ({ next }: any) => (boards.push(next), (board = next)),
      looks_set: ({ projectId, look }: any) => (looks.push([projectId, look]), { [projectId]: look }),
      helper_get: () => ({ threadId: null }), font_get: () => ({ latin: "", cyrillic: "" }), status: () => ({}),
    } as any,
    sdk: { projects: { update: async (args: any) => (updates.push(args), {}) } } as any,
  });
  await ui.findByText("Работа");
  return { ui, boards, looks, updates };
}

test("a group gets a colour, an icon and a name, and gives them back", async () => {
  const { ui, boards } = await panel();
  const last = () => boards.at(-1).groups[0];
  fireEvent.click(ui.getByLabelText("Оформить группу Работа"));
  fireEvent.click(ui.getByLabelText("Цвет: Слива"));
  expect(last().look).toEqual({ color: 8 });
  fireEvent.click(ui.getByText("🍇"));
  expect(last().look).toEqual({ color: 8, emoji: "🍇" });
  fireEvent.change(ui.getByLabelText("Свой эмодзи"), { target: { value: "👩‍💻" } });
  expect(last().look.emoji).toBe("👩‍💻");
  const name = ui.getByLabelText("Название");
  fireEvent.change(name, { target: { value: "🍇 Слива" } });
  fireEvent.keyDown(name, { key: "Enter" });
  expect(last()).toMatchObject({ name: "🍇 Слива", projects: ["p1"] });
  fireEvent.click(ui.getByText("Убрать цвет"));
  expect(last().look).toEqual({ emoji: "👩‍💻" });
});

test("a project is dressed and renamed from the list; the personal space and the helper get names of their own", async () => {
  const { ui, looks, updates } = await panel();
  const dress = (name: string) => {
    fireEvent.click(ui.getByRole("button", { name: `Действия: ${name}` }));
    fireEvent.click(ui.getByRole("menuitem", { name: "Название, цвет и значок" }));
  };
  dress("alpha");
  fireEvent.click(ui.getByLabelText("Цвет: Серый"));
  expect(looks.at(-1)).toEqual(["p1", { color: 15 }]);
  const name = ui.getByLabelText("Название");
  fireEvent.change(name, { target: { value: "beta" } });
  fireEvent.blur(name);
  expect(updates).toEqual([{ projectId: "p1", name: "beta" }]);
  dress("Личное");
  // Only one project's editor is open at a time.
  fireEvent.change(ui.getByLabelText("Название"), { target: { value: "Моё" } });
  fireEvent.blur(ui.getByLabelText("Название"));
  expect(looks.at(-1)).toEqual(["me", { name: "Моё" }]);
  expect(updates).toHaveLength(1);
  fireEvent.click(ui.getByText("Готово"));
  fireEvent.click(ui.getByLabelText("Оформить: Помощник"));
  fireEvent.change(ui.getByLabelText("Название"), { target: { value: "Штурман" } });
  fireEvent.blur(ui.getByLabelText("Название"));
  expect(looks.at(-1)).toEqual(["helper", { name: "Штурман" }]);
});

test("only emoji become icons", () => {
  expect([emojiOf("abc"), emojiOf("a🚀"), emojiOf("🇷🇸"), emojiOf("🍇🐱")]).toEqual([undefined, "🚀", "🇷🇸", "🐱"]);
});

test("the backdrop and the panel are tuned apart, and go back to the usual", async () => {
  const { ui } = await panel();
  const css = (name: string) => document.documentElement.style.getPropertyValue(name);
  expect([css("--ws-back"), css("--ws-back-k"), css("--ws-panel-turn"), css("--ws-fill")]).toEqual(["var(--ws-tint)", "1", "1", "0.333"]);
  const dots = ui.getByRole("button", { name: "Группы, вид и подсказки" });
  fireEvent.click(dots);
  fireEvent.click(ui.getByRole("menuitem", { name: "Вид окна" }));
  // Plates are the usual until the slider moves, then solid or an outline.
  const clear = () => ui.getByRole("slider", { name: /Прозрачность/ }) as HTMLInputElement;
  expect([clear().value, css("--ws-fill")]).toEqual(["90", "0.333"]);
  fireEvent.change(clear(), { target: { value: "70" } });
  expect(css("--ws-fill")).toBe("1");
  fireEvent.change(clear(), { target: { value: "100" } });
  expect(css("--ws-fill")).toBe("0");
  fireEvent.click(ui.getByRole("radio", { name: /^Стекло/ }));
  fireEvent.change(clear(), { target: { value: "0" } });
  expect(css("--ws-fill")).toBe("2.2");
  fireEvent.click(ui.getByRole("button", { name: "Фон" }));
  fireEvent.click(ui.getByLabelText("Фон, цвет: Морской"));
  fireEvent.click(ui.getByRole("button", { name: "Панель" }));
  fireEvent.change(ui.getByLabelText("Панель: любой другой цвет"), { target: { value: "#ff0000" } });
  fireEvent.change(ui.getByRole("slider", { name: /Сила цвета/ }), { target: { value: "0" } });
  expect([css("--ws-back"), css("--ws-back-k"), css("--ws-panel"), css("--ws-panel-k")]).toEqual(["#0e7490", "1", "#ff0000", "0"]);
  fireEvent.click(ui.getByRole("button", { name: "Общее" }));
  fireEvent.click(ui.getByText("Сбросить всё"));
  expect([css("--ws-back"), css("--ws-panel"), css("--ws-panel-k"), css("--ws-fill")]).toEqual(["var(--ws-tint)", "var(--ws-tint)", "1", "0.333"]);
  fireEvent.keyDown(ui.getByText("Сбросить всё"), { key: "Escape" });
  expect(ui.queryByText("Сбросить всё")).toBeNull();
  expect(document.activeElement).toBe(dots);
  ui.unmount();
  expect(css("--ws-back")).toBe("");
});

test("a broken stored backdrop is put right", () => {
  expect(readScene(null)).toEqual(SCENE);
  expect(readScene({ back: { color: "url(x)", power: 900, play: 10 }, cards: Number.NaN } as never)).toEqual({ ...SCENE, back: { color: null, power: 70, play: 10 } });
  expect(sceneVars(SCENE)["--ws-back-k"]).toBe("1");
});

test("an emoji on the tile is not repeated beside it", () => {
  const ws = (name: string, emoji?: string) => ({ name, color: "#000", look: emoji ? { emoji } : {} });
  expect([ws("🍇 Слива"), ws("🍇 Слива", "🚀"), ws("Слива", "🍇"), ws("🍇")].map(nameBeside)).toEqual(["Слива", "🍇 Слива", "Слива", "🍇"]);
});
