import { expect, test } from "vitest";
import { isSaid, runsOf, wordsIn, type Row } from "../midway";

const talk = (id: string): Row => ({ id, kind: "conversation" });
const run = (id: string, status = "completed"): Row => ({ id, kind: "work", status });
const think = (id: string, detail: string, status = "completed"): Row => ({ id, kind: "system", operationKind: "reasoning", status, detail });

test("a second thought in a row is said to the user, in any language", () => {
  const [first, second] = [think("t", "I should look at the table"), think("w", "Found three mistakes")];
  expect(isSaid(first, undefined)).toBe(false);
  expect(isSaid(second, first)).toBe(true);
  expect(isSaid(second, run("c"))).toBe(false);
  expect(isSaid(think("w", "  "), first)).toBe(false);
  // Still being written, or still being thought before it.
  expect(isSaid(think("w", "Found", "pending"), first)).toBe(false);
  expect(isSaid(second, think("t", "Hm", "pending"))).toBe(false);
});

test("without a thought before them, words are known by their language", () => {
  expect(isSaid(think("w", "Нашёл ошибку в `cart.ts`, исправляю."), run("c"))).toBe(true);
  expect(isSaid(think("w", "表を直しました"), undefined)).toBe(true);
  expect(isSaid(think("w", "The button says «Готово»"), undefined)).toBe(false);
  expect(isSaid(think("w", "42"), undefined)).toBe(false);
});

test("the rows between two messages are one run", () => {
  const rows = [talk("q"), think("t1", "Hm"), think("w1", "**Нашёл** ошибку:\n\n\n- `одну`\n2. вторую\n"), run("c1"), talk("a"), run("c2"), think("t2", "So")];
  expect(runsOf(rows, false)).toEqual([
    { ids: ["t1", "w1", "c1"], words: [null, "Нашёл ошибку:\n\n• одну\n2. вторую", null], open: false },
    { ids: ["c2", "t2"], words: [null, null], open: false },
  ]);
  // A thought before a message says nothing about the words after it.
  expect(runsOf([think("t", "Hm"), talk("a"), think("w", "Well then")])[1]!.words).toEqual([null]);
  expect(runsOf([])).toEqual([]);
});

test("the last runs of a chat may still grow, above the reports that have come meanwhile", () => {
  const rows = [run("c1"), talk("a"), run("c2"), talk("b"), run("c3"), talk("report"), talk("report 2"), run("c4")];
  expect(runsOf(rows).map((one) => one.open)).toEqual([false, true, true, true]);
  // An older page ends where the next one begins.
  expect(runsOf(rows, false).some((one) => one.open)).toBe(false);
});

test("each drawn line holds the words up to the next one", () => {
  const all = { ids: ["a", "b", "c", "d", "e"], words: [null, "one", null, "two", "three"], open: false };
  expect(wordsIn(all, ["a"])).toEqual(new Map([["a", ["one", "two", "three"]]]));
  expect(wordsIn(all, ["d", "a", "elsewhere"])).toEqual(new Map([["a", ["one"]], ["d", ["two", "three"]]]));
  expect(wordsIn(all, ["c", "d"])).toEqual(new Map([["c", []], ["d", ["two", "three"]]]));
  expect(wordsIn(all, [])).toEqual(new Map());
});
