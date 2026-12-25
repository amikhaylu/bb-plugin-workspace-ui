// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { EN, EN_FORMS } from "../en";
import { followLanguage, setPick, spoken } from "../follow";
import { getLang, plural, tr } from "../lang";
import { ago } from "../model";
import { words } from "./words";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

test("every Russian phrase has its English, and none is left bare", () => {
  const { said, forms, bare } = words(process.cwd());
  expect(said.length).toBeGreaterThan(200);
  expect(said.filter((phrase) => !(phrase in EN))).toEqual([]);
  expect(forms.filter((form) => !(form in EN_FORMS))).toEqual([]);
  expect(bare).toEqual([]);
  expect(Object.keys(EN).filter((phrase) => /[А-Яа-яЁё]/.test(phrase) && !said.includes(phrase))).toEqual([]);
  const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();
  for (const [russian, english] of Object.entries(EN)) {
    expect(slots(english), russian).toBe(slots(russian));
    expect(english).not.toMatch(/[А-Яа-яЁё]/);
  }
});

test("numbers and times read right in both languages", () => {
  setPick("en");
  expect([plural(1, "чат", "чата", "чатов"), plural(5, "чат", "чата", "чатов")]).toEqual(["1 chat", "5 chats"]);
  expect(tr("{0} назад", ago(0, 5 * 60_000))).toBe("5 min ago");
  setPick("ru");
  expect([1, 3, 11, 22].map((n) => plural(n, "чат", "чата", "чатов"))).toEqual(["1 чат", "3 чата", "11 чатов", "22 чата"]);
});

test("the language is the one bb's own buttons speak", () => {
  const says = (...labels: string[]) => {
    document.body.innerHTML = labels.map((l) => `<button aria-label="${l}"></button>`).join("");
    return spoken(document);
  };
  expect(says("Home", "Settings (⌘ ,)")).toBe("en");
  expect(says("Главная", "Settings (⌘ ,)")).toBe("ru");
  expect(says("Настройки (⌘ ,)")).toBe("ru");
  // Not bb's words, or a language there is no translation for yet.
  expect(says("Homework", "Настройкин")).toBeNull();
});

test("a translator that starts late does not make the words jump", async () => {
  vi.useFakeTimers();
  setPick("auto");
  document.body.innerHTML = '<button aria-label="Главная"></button>';
  const stop = followLanguage(document);
  expect(getLang()).toBe("ru");
  document.querySelector("button")!.setAttribute("aria-label", "Home");
  await vi.advanceTimersByTimeAsync(900);
  expect(getLang()).toBe("ru");
  await vi.advanceTimersByTimeAsync(2000);
  expect(getLang()).toBe("en");
  // The user's own choice wins over what bb speaks.
  setPick("ru");
  expect(getLang()).toBe("ru");
  stop();
});
