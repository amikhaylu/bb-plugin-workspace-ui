import { expect, test } from "vitest";
import { setLang } from "../lang";
import { journal, readSteps, type StepEvent } from "../pulse";
import { guessRole, roleName, taskOf, ROLE_IDS } from "../roles";

test("a role is read from the title first, then from the task", () => {
  setLang("ru");
  const cases: [string, string, string][] = [
    ["Бэкендер: API корзины", "", "backend"],
    ["Автор текстов: кнопки", "", "writer"],
    ["Админ: резервные копии", "", "admin"],
    ["Frontend developer: checkout page", "", "frontend"],
    ["Video maker: intro", "", "director"],
    ["Checkout page", "You are a tester. Check the page.", "tester"],
    ["Экран оплаты", "Ты дизайнер, оркестратор проверяет тебя. Нарисуй экран.", "designer"],
    // It checks the films, it does not make them.
    ["Проверяющий роликов", "", "reviewer"],
    // "Ты не …" is about somebody else.
    ["Корзина", "Ты не тестировщик. Просто собери список.", "worker"],
    // "авторизация" begins like "автор" and has nothing to do with texts.
    ["Авторизация", "", "worker"],
    ["Разное", "", "worker"],
  ];
  for (const [title, task, role] of cases) expect([title, guessRole(title, task)]).toEqual([title, role]);
  // Every role answers to its own name, in both languages: agents are named so.
  for (const lang of ["ru", "en"] as const) {
    setLang(lang);
    for (const id of ROLE_IDS) expect(guessRole(`${roleName(id)}: something`, "")).toBe(id);
  }
  setLang("ru");
});

test("the task loses the role that stands beside it, and nothing else", () => {
  expect(taskOf("Бэкендер: api корзины", "backend")).toBe("Api корзины");
  expect(taskOf("Автор текстов: кнопки", "writer")).toBe("Кнопки");
  expect(taskOf("Живая игра: разбор", "researcher")).toBe("Живая игра: разбор");
  expect(taskOf("Проект 18: списки", "worker")).toBe("Проект 18: списки");
  // The user said it is somebody else: the title is shown whole.
  expect(taskOf("Бэкендер: API корзины", "tester")).toBe("Бэкендер: API корзины");
});

const event = (type: string, createdAt: number, item: object | null): StepEvent => ({ type, createdAt, data: item && { item } });

test("a step that ended is told once, and the same deed in a row is one line", () => {
  const steps = readSteps([
    event("item/started", 90, { id: "g", type: "commandExecution", command: "/bin/zsh -lc 'cd /x && npx vitest run'" }),
    event("item/completed", 80, { id: "f", type: "fileChange", changes: [{ path: "/x/a.ts" }, { path: "/x/a.ts" }] }),
    event("item/completed", 70, { id: "e", type: "fileChange", changes: [{ path: "/x/b.ts" }] }),
    event("item/started", 60, { id: "e", type: "fileChange", changes: [{ path: "/x/b.ts" }] }),
    event("item/completed", 50, { id: "d", type: "agentMessage", text: "**Готово**: форма собрана" }),
    event("item/completed", 40, { id: "c", type: "reasoning", content: [], summary: [] }),
    event("item/completed", 30, { id: "b", type: "somethingNew" }),
    event("item/completed", 20, null),
  ]);
  expect(steps.map((s) => [s.id, s.kind, s.what, s.live])).toEqual([
    ["g", "test", "npx vitest run", true],
    ["f", "edit", "a.ts", false],
    ["e", "edit", "b.ts", false],
    ["d", "say", "Готово: форма собрана", false],
    ["c", "think", "", false],
  ]);
  expect(journal(steps).map((l) => [l.kind, l.count, l.what.join()])).toEqual([["test", 1, "npx vitest run"], ["edit", 2, "a.ts,b.ts"], ["say", 1, "Готово: форма собрана"]]);
});
