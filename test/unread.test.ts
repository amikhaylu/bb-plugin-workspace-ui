import { expect, test } from "vitest";
import { isQuiet, turned } from "../folding";
import { reportOf } from "../keep";
import { cssText } from "../plain";
import { isNote, isReport, isSeen, leftOut, needed, pushed, Reader, spare, type Asked, type Said } from "../unread";

const say = (id: string, messageSeq: number): Said => ({ id, messageSeq, preview: id });
const ask = (id: string, messageSeq: number, preview = "Вопрос", senderThreadId: string | null = null): Asked => ({ id, messageSeq, preview, senderThreadId });
const REPORT = "[bb system] @thread:thr_a1 completed: **Готово.** Ошибок `нет`.";
const long = () => 500;

/** Looks every quarter of a second, as the chat does. */
function watch(reader: Reader, said: Said[], visible: string[], from: number, ms: number, present = true) {
  for (let at = from; at <= from + ms; at += 250) reader.look(said, new Set(visible), at, present, long);
}

test("a report is what nobody typed", () => {
  expect(isReport(ask("r", 1, REPORT))).toBe(true);
  expect(isReport(ask("r", 1, "привет", "thr_b"))).toBe(true);
  expect(isReport(ask("q", 1))).toBe(false);
});

test("words are read when they stood in sight long enough, and only while the user was there", () => {
  const reader = new Reader();
  const said = [say("old", 1), say("new", 5)];
  watch(reader, said, ["old", "new"], 0, 1_000);
  expect(reader.isRead("old")).toBe(true);
  expect(reader.isRead("new")).toBe(false);
  watch(reader, said, ["new"], 1_250, needed(500), false);
  expect(reader.isRead("new")).toBe(false);
  watch(reader, said, ["new"], 60_000, needed(500) + 1_000);
  expect(reader.isRead("new")).toBe(true);
  expect(needed(100_000)).toBe(60_000);
});

test("a sleeping computer does not count as reading", () => {
  const reader = new Reader();
  const said = [say("old", 1), say("new", 5)];
  reader.look(said, new Set(["new"]), 0, true, long);
  reader.look(said, new Set(["new"]), 3_600_000, true, long);
  expect(reader.isRead("new")).toBe(false);
});

test("a message that is being written is read only as far as it goes", () => {
  const reader = new Reader();
  const said = [say("old", 1), say("new", 5)];
  let letters: number | undefined = 80;
  const look = (from: number, ms: number) => {
    for (let at = from; at <= from + ms; at += 250) reader.look(said, new Set(["new"]), at, true, () => letters);
  };
  look(0, 20_000);
  expect(reader.isRead("new")).toBe(true);
  // Two hundred letters more: the time spent on the first line does not pay for them.
  letters = 280;
  look(20_250, 5_000);
  expect(reader.isRead("new")).toBe(false);
  // Its row is not drawn for a moment: the length is not forgotten.
  letters = undefined;
  look(25_500, 1_000);
  expect(reader.isRead("new")).toBe(false);
  letters = 280;
  look(26_750, 5_000);
  expect(reader.isRead("new")).toBe(true);
  // Going to the end reads what stands there, not what is still to come.
  letters = 600;
  look(32_000, 250);
  reader.readAll(said);
  expect(reader.isRead("new")).toBe(true);
  letters = 900;
  look(32_500, 250);
  expect(reader.isRead("new")).toBe(false);
});

test("a message loses its beginning, and one taller than the window its end", () => {
  expect(spare({ top: 40, bottom: 200, room: 500 })).toBe(40);
  expect(spare({ top: -60, bottom: 100, room: 500 })).toBe(-60);
  expect(spare({ top: -400, bottom: 500, room: 500 })).toBe(0);
  expect(spare({ top: -700, bottom: 200, room: 500 })).toBe(-300);
  expect(isSeen({ top: -400, bottom: 30, room: 500 })).toBe(true);
  expect(isSeen({ top: -400, bottom: 10, room: 500 })).toBe(false);
  expect(isSeen({ top: 495, bottom: 700, room: 500 })).toBe(false);
  expect(isSeen({ top: 0, bottom: 0, room: 500 })).toBe(false);
});

test("a note is followed by more words of the same turn, an answer by a person, a report or nothing", () => {
  const of = (turn: string, item: number, seq: number) => say(`thr:assistant:kind:assistant|turn:${turn}|parent:root|item:${item}`, seq);
  const said = [of("t1", 1, 2), of("t1", 2, 4), of("t1", 3, 8), of("t2", 4, 12), say("other", 14), say("another", 15)];
  const asked = [ask("q", 1), ask("r", 6, REPORT), ask("q2", 10)];
  expect(said.map((m) => isNote(m, said, asked))).toEqual([true, false, false, false, false, false]);
});

test("the note tells which way the unread words are, and only when a report moved them", () => {
  const a = say("a", 2);
  const b = say("b", 9);
  const report = ask("r", 5, REPORT);
  const moved = pushed([a, b], [report]);
  expect([...moved]).toEqual(["a", "b"]);
  expect(leftOut([a], [report], moved, true)).toEqual({ above: [a], below: [] });
  expect(leftOut([a], [say("later", 7)], pushed([a], []), true)).toEqual({ above: [], below: [] });
  expect(leftOut([a, b], [a], moved, false)).toEqual({ above: [], below: [b] });
  expect(leftOut([b], [a], moved, true)).toEqual({ above: [], below: [] });
  // An answer that goes on growing above the report has the greater number of the two.
  expect(leftOut([b], [report], moved, true, (id) => (id === "b" ? -80 : 300))).toEqual({ above: [b], below: [] });
  expect(pushed([a, say("new", 9)], [ask("r", 1, REPORT)]).has("new")).toBe(false);
  const reader = new Reader();
  reader.readAll([a, b]);
  expect(reader.unread([a, b])).toEqual([]);
});

test("the line under an agent tells what it reports", () => {
  expect(reportOf(REPORT)).toBe("Готово. Ошибок нет.");
  expect(reportOf("[bb system] @thread:thr_a1 completed:")).toBe("");
  // Nothing of a report may end the string or the style it stands in.
  expect(cssText('а"б\\в</style>\nг')).toBe("а\\22 б\\5c в\\3c /style>\\a г");
});

test("one switch shows only the answer for every agent, and leaves bb's own ways alone", () => {
  const kinds = [{ id: "claude-code", completedTurnDisplay: "flat" }, { id: "codex", completedTurnDisplay: "collapse" }] as const;
  expect(isQuiet({}, kinds)).toBe(false);
  const quiet = turned({ codex: "flat", gone: "flat" }, kinds, true);
  expect(quiet).toEqual({ "claude-code": "collapse", gone: "flat" });
  expect(isQuiet(quiet, kinds)).toBe(true);
  expect(turned(quiet, kinds, false)).toEqual({ codex: "flat", gone: "flat" });
  expect(isQuiet({}, [])).toBe(false);
});
