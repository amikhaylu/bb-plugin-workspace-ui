// @vitest-environment jsdom
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, expect, test } from "vitest";
import { setPick } from "../follow";
import { pageOf, type Item } from "../where";

afterEach(cleanup);

const project = (id: string, name: string, more: object = {}) => ({ id, name, isPersonal: false, gitRemoteUrl: null, ...more });
const item = (name: string, places: string[], more: Partial<Item> = {}): Item => ({ id: name, kind: "skill", name, about: `About ${name}`, places, home: null, readers: [], from: null, ...more });
const open = async (items: () => Item[], rpc: Record<string, (input: any) => unknown> = {}, subPath = "") => {
  setPick("ru");
  const app = await loadPluginApp(() => import("../app"));
  return renderSlot(app.navPanels.find((p) => p.id === "skills")! as any, { subPath } as any, {
    sidebarThreads: { status: "ready", projects: [project("shop", "Магазин"), project("blog", "Блог"), project("me", "Me", { isPersonal: true })], threads: [], sections: [] },
    providers: { providers: [{ id: "claude-code", displayName: "Claude Code" }] },
    rpc: {
      library: () => ({ items: items(), plugins: ["git", "guide", "memory", "vis", "worktree"].map((name) => ({ name, about: `By ${name}` })) }),
      board_get: () => ({ groups: [{ id: "w", name: "Работа", projects: ["shop"] }], loose: ["blog", "me"] }),
      looks_get: () => ({}),
      library_find: () => [],
      ...rpc,
    },
  } as any);
};
const asked = (ui: any, method: string) => ui.inspection.rpcCalls.filter((c: any) => c.method === method).map((c: any) => c.input);

test("each place shows what works there, and a tick gives it to one more", async () => {
  let all = [item("pdf", ["all"]), item("css", ["group:w"]), item("off", []), item("brand", [], { home: "all", readers: ["claude-code"] }), item("tester", ["all"], { kind: "agent" })];
  const ui = await open(() => all, { library_place: ({ id, places }) => ((all = all.map((i) => (i.id === id ? { ...i, places } : i))), null) });
  const everywhere = await ui.findByRole("region", { name: "Во всех проектах" });
  within(everywhere).getByText("pdf");
  within(everywhere).getByText("brand");
  expect(ui.queryByText("tester")).toBeNull();
  const group = await ui.findByRole("region", { name: "Работа" });
  within(group).getByText("В каждом проекте группы: Магазин");
  within(group).getByText("css");
  within(ui.getByRole("region", { name: "Нигде не включены" })).getByText("off");
  // Places with nothing of their own wait in a row, one click away.
  const empty = ui.getByRole("region", { name: "Добавить в группу или проект" });
  expect([...empty.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["ММагазин", "ББлог", "ЛЛичное"]);
  // What bb brings itself is only shown: the first few, the rest on a click.
  const brought = ui.getByRole("region", { name: "От bb и его плагинов" });
  expect(brought.querySelectorAll("li")).toHaveLength(3);
  fireEvent.click(within(brought).getByText("Ещё 2"));
  within(brought).getByText("worktree");

  fireEvent.click(ui.getByRole("button", { name: "Где работает «css»: Работа" }));
  const box = (name: string) => ui.getByRole("menuitemcheckbox", { name: new RegExp(name) });
  expect(box("Работа").getAttribute("aria-checked")).toBe("true");
  fireEvent.click(box("Блог"));
  await waitFor(() => expect(asked(ui, "library_place")).toEqual([{ id: "css", places: ["group:w", "project:blog"] }]));
  // The row stays under the hand until the list is closed.
  await waitFor(() => expect(box("Блог").getAttribute("aria-checked")).toBe("true"));
  expect(ui.queryByRole("region", { name: "Блог" })).toBeNull();
  // "Everywhere" takes the place of all the others.
  fireEvent.click(box("Во всех проектах"));
  await waitFor(() => expect(asked(ui, "library_place").at(-1)).toEqual({ id: "css", places: ["all"] }));
  await waitFor(() => expect((box("Блог") as HTMLButtonElement).disabled).toBe(true));
  fireEvent.keyDown(box("Во всех проектах"), { key: "Escape" });
  await waitFor(() => expect(ui.queryByRole("region", { name: "Работа" })).toBeNull());
  within(everywhere).getByText("css");

  // A file of the user's own is given to all agents, never removed.
  fireEvent.click(ui.getByRole("button", { name: "Где работает «brand»: Дать всем" }));
  ui.getByText(/его уже читают: Claude Code/);
  fireEvent.click(ui.getByRole("button", { name: "Что можно сделать с «brand»" }));
  expect(ui.queryByRole("menuitem", { name: "Убрать" })).toBeNull();
  fireEvent.click(ui.getByRole("menuitem", { name: "Начать чат" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("Используй скилл «brand»: ");
});

test("a skill is found by words or by a link and added where the button stands", async () => {
  let all: Item[] = [item("maps-old", ["group:w"])];
  const ui = await open(() => all, {
    library_find: ({ query }) => [{ link: "https://www.skills.sh/me/kit/maps", name: query || "popular", about: "", repo: "me/kit", installs: 4_900_000 }],
    library_look: ({ kind, query }) => ({ repo: "me/kit", total: 9, other: kind === "skill" ? 3 : 1, finds: Array.from({ length: 9 }, (_, i) => ({ path: `skills/${i}`, kind, name: `${query || "one"}-${i}`, about: "x" })) }),
    library_add: ({ places, finds }) => ((all = [...all, item("one-0", places, { id: "new", from: `me/kit/${finds[0]?.path ?? "all"}` })]), []),
    library_remove: () => ((all = []), null),
  });
  fireEvent.click(within(await ui.findByRole("region", { name: "Добавить в группу или проект" })).getByText("Блог"));
  const field = () => ui.getByLabelText(/^Найти (скилл|агента) или вставить ссылку на GitHub$/);
  await ui.findByText("popular");
  expect(ui.getByTitle("Установок: 4900000").textContent).toMatch(/4,9/);
  fireEvent.change(field(), { target: { value: "maps" } });
  // What the user has already comes before the catalogue.
  await ui.findByText("Уже есть у вас");
  await ui.findByText("В каталоге");
  fireEvent.click(ui.getByRole("button", { name: "Добавить «maps»" }));
  await waitFor(() => expect(asked(ui, "library_add")[0]).toEqual({ link: "https://www.skills.sh/me/kit/maps", finds: [], places: ["project:blog"] }));

  fireEvent.change(field(), { target: { value: "https://example.com/me/kit" } });
  await ui.findByText(/Не открылось\. Нужна ссылка/);
  fireEvent.change(field(), { target: { value: "https://github.com/me/kit" } });
  await ui.findByText("me/kit");
  fireEvent.click(ui.getByRole("button", { name: "Добавить «one-1»" }));
  await waitFor(() => expect(asked(ui, "library_add")[1]).toEqual({ link: "https://github.com/me/kit", finds: [{ path: "skills/1", kind: "skill" }], places: ["project:blog"] }));
  await ui.findByText("Добавлен");
  fireEvent.change(ui.getByLabelText("Найти в этом репозитории"), { target: { value: "two" } });
  await ui.findByText("two-0");
  fireEvent.click(ui.getByText("Добавить все: 9"));
  await waitFor(() => expect(asked(ui, "library_add").at(-1)).toEqual({ link: "https://github.com/me/kit", finds: [], places: ["project:blog"], all: { kind: "skill", query: "two" } }));
  fireEvent.click(ui.getByText("Здесь есть и готовые агенты: 3"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain('"agents"');

  // Removing deletes files, so it is asked about first.
  fireEvent.click(ui.getAllByRole("button", { name: "Что можно сделать с «one-0»" })[0]!);
  fireEvent.click(ui.getByRole("menuitem", { name: "Убрать" }));
  ui.getByText("Убрать «one-0» отовсюду? Файлы тоже удалятся.");
  expect(asked(ui, "library_remove")).toEqual([]);
  fireEvent.click(ui.getByRole("button", { name: "Убрать" }));
  await waitFor(() => expect(asked(ui, "library_remove")).toEqual([{ id: "new" }]));
});

test("ready-made agents stand on their own side, and one's own is made in a chat", async () => {
  const ui = await open(() => [item("tester", ["project:shop"], { kind: "agent" }), item("pdf", ["all"])], {}, "agents");
  const shop = await ui.findByRole("region", { name: "Магазин" });
  within(shop).getByText("tester");
  expect(ui.queryByText("pdf")).toBeNull();
  fireEvent.click(within(shop).getByRole("button", { name: "Добавить" }));
  fireEvent.click(ui.getByRole("button", { name: "Сделать свой" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toMatch(/"projectId":"shop".*bb workspace-ui add ФАЙЛ\.md --for project/);
  // There is no catalogue of agents: nothing is asked for before a link.
  expect(asked(ui, "library_find")).toEqual([]);
});

test("a project's own page shows what reaches it, from the nearest to the widest", async () => {
  const items = [item("pdf", ["all"]), item("css", ["group:w"]), item("seo", ["project:blog"])];
  const ui = await open(() => items, {}, pageOf("skill", "project:shop"));
  await ui.findByText("css");
  expect(ui.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["Магазин", "Работа", "Во всех проектах"]);
  within(ui.getByRole("region", { name: "Магазин" })).getByText("Пока пусто.");
  expect(ui.queryByText("seo")).toBeNull();
  // The other side keeps to the same project.
  fireEvent.click(ui.getByText("Готовые агенты"));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain(pageOf("agent", "project:shop"));
  fireEvent.click(ui.getByText("Показать все места"));
  expect(pageOf("skill")).toBe("");
});

test("the catalogue offers what is not there yet, and a place is chosen on the spot", async () => {
  let all: Item[] = [item("pdf", ["all"]), ...["a", "b", "c", "d"].map((n) => item(`own-${n}`, ["group:w"]))];
  const row = (name: string) => ({ link: `https://www.skills.sh/me/kit/${name}`, name, about: "x", repo: "me/kit", installs: 10 });
  const ui = await open(() => all, {
    library_find: ({ query }) => (query ? [row("maps"), row("PDF")] : ["PDF", "one", "two", "three", "four", "five"].map(row)),
    library_add: ({ places }) => ((all = [...all, item("one", places, { id: "new", from: "me/kit/one" })]), []),
  });
  const catalogue = await ui.findByRole("region", { name: "Каталог" });
  const names = () => [...catalogue.querySelectorAll("li")].map((li) => li.querySelector("button")!.textContent);
  await waitFor(() => expect(names()).toEqual(["one", "two", "three"]));
  // One more than the few is shown at once: nothing is folded for its sake.
  expect(ui.getByRole("region", { name: "Работа" }).querySelectorAll("li")).toHaveLength(4);
  fireEvent.click(within(catalogue).getByText("Ещё 2"));
  expect(names()).toEqual(["one", "two", "three", "four", "five"]);

  fireEvent.click(within(catalogue).getByRole("button", { name: "Добавить «one»" }));
  fireEvent.click(ui.getByRole("menuitemcheckbox", { name: /Блог/ }));
  expect(ui.queryByRole("menu")).toBeNull();
  await waitFor(() => expect(asked(ui, "library_add")).toEqual([{ link: "https://www.skills.sh/me/kit/one", finds: [], places: ["project:blog"] }]));
  within(await ui.findByRole("region", { name: "Блог" })).getByText("one");
  within(catalogue).getByText("Добавлен");

  // One search for what is here and what is not.
  fireEvent.change(ui.getByRole("searchbox", { name: "Найти скилл" }), { target: { value: "maps" } });
  await waitFor(() => expect(names()).toEqual(["maps"]));
  expect(ui.queryByText("own-a")).toBeNull();
  // Places without such skills step aside.
  expect(ui.queryByRole("region", { name: "Во всех проектах" })).toBeNull();
  fireEvent.change(ui.getByRole("searchbox", { name: "Найти скилл" }), { target: { value: "" } });
  // Adding to one place brings its own catalogue.
  fireEvent.click(within(ui.getByRole("region", { name: "Во всех проектах" })).getByRole("button", { name: "Добавить" }));
  expect(ui.queryByRole("region", { name: "Каталог" })).toBeNull();
});
