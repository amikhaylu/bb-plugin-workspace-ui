import { expect, test } from "vitest";
import { foldedBefore, type Line } from "../answers";

const say = (id: string, text = "Готово, ролик в папке."): Line => ({ id, kind: "conversation", role: "assistant", text });
const report: Line = { id: "s", kind: "conversation", role: "user", initiator: "system", text: "[bb system]" };
const agent: Line = { ...report, id: "g", initiator: "agent" };
const typed: Line = { id: "u", kind: "conversation", role: "user", initiator: "user", text: "Вопрос" };
const work: Line = { id: "w", kind: "work" };
const thought: Line = { id: "r", kind: "system", operationKind: "reasoning" };
const ids = (rows: Line[]) => foldedBefore(rows, "end").map((a) => a.id);
const long = "а".repeat(900);

test("an answer before a report is kept, however short, and the notes on the way are not", () => {
  expect(ids([typed, thought, say("note"), work, say("a"), report])).toEqual(["a"]);
  expect(ids([typed, say("a"), thought, agent, work, say("b"), report, thought])).toEqual(["a", "b"]);
  expect(ids([typed, say("note"), work])).toEqual([]);
  expect(ids([typed, say("a", " \n"), report])).toEqual([]);
});

test("a long text before a command is an answer too", () => {
  expect(ids([typed, say("a", long), work])).toEqual(["a"]);
});

test("what bb leaves in sight is not taken twice", () => {
  // Two messages in a row, also with a thought between them.
  expect(ids([typed, say("a", long), thought])).toEqual([]);
  // The words before the user's own message, and everything above them.
  expect(ids([say("a"), report, say("b"), typed, work])).toEqual([]);
  // The message itself and what came after it.
  expect(ids([say("a"), report, say("end"), work, say("c"), report])).toEqual(["a"]);
});

test("words before a result of the agent's own tool are a note, not an answer", () => {
  const result: Line = { ...report, systemMessageKind: "tool-result-delivered" };
  const note: Line = { id: "n", kind: "conversation", role: "assistant", text: "Сейчас проверю файлы." };
  expect(foldedBefore([note, result, { id: "c", kind: "work" }], "last")).toEqual([]);
  expect(foldedBefore([note, { ...report, systemMessageKind: "child-completed" }, { id: "c", kind: "work" }], "last").map((a) => a.id)).toEqual(["n"]);
});
