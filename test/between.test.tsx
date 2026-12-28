// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { Run } from "../midway";

const THOUGHT = (id: string) => `main:turn:op:reasoning:${id}`;
const GROUP = (id: string) => `main:turn:work-summary:${id}`;
const draw = (html: string) => act(async () => void (document.querySelector("#chat")!.innerHTML = html));
const line = (id: string, text: string) => `<div data-timeline-row-id="${id}"><span>${text}</span></div>`;
/** The line at the end of a chat, where bb shows what is being written. */
const live = (text: string) => `<div class="group/timeline-row"><button><span title="${text}"><span data-motion="shine" class="truncate whitespace-pre">${text}</span></span></button></div>`;
const isWriting = () => !!document.querySelector("[data-ws-written]");
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const sheet = () => Array.from(document.querySelectorAll("style"), (s) => s.textContent).join("\n");

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "<main><div id=chat></div></main>";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

async function chat(answer: (rows: string[]) => { off: boolean; runs: Run[] }) {
  const asked: string[][] = [];
  const app = await loadPluginApp(() => import("../app"));
  const rail = app.threadRails.find((r) => r.id === "unread")!;
  // The first question is only whether to watch this chat.
  const between = async ({ rows }: { rows: string[] }) => (rows.length > 0 && asked.push(rows), answer(rows));
  const props = { threadId: "main", projectId: "p", environment: null, visible: true } as any;
  const ui = renderSlot(rail as any, props, { rpc: { between } } as any);
  await later(200);
  return { asked, ui };
}

test("words are read in full while they are written, and stay after that", async () => {
  let runs: Run[] = [];
  const { asked } = await chat(() => ({ off: false, runs }));
  expect(asked).toEqual([]);
  const [t, w] = [THOUGHT("t"), THOUGHT("w")];
  runs = [{ ids: [t], words: [null], open: true }];
  await draw(live("I should look at the table"));
  expect(isWriting()).toBe(false);
  await draw(line(t, "Thought") + live("Found three"));
  expect(isWriting()).toBe(true);
  await later(200);
  expect(asked).toEqual([[t]]);
  await draw(line(t, "Thought") + live("Found **three** mistakes"));
  // bb puts a grey word in their place, and nothing is gone for a moment.
  await draw(line(t, "Thought") + line(w, "Thought"));
  expect(sheet()).toContain('content:"Found three mistakes"');
  runs = [{ ids: [t, w], words: [null, 'Found "three" mistakes, all in one file'], open: true }];
  await later(100);
  expect(asked).toHaveLength(2);
  expect(sheet()).toContain("Found \\22 three\\22  mistakes, all in one file");
  expect(sheet().match(/>\*\{display:none\}/g)).toHaveLength(1);
  // bb gathers the lines into a closed group: the words stand above it.
  runs = [{ ids: [t, w, "main:cmd"], words: [null, "Found three mistakes", null], open: false }];
  await draw(line(GROUP(t), "Ran a command"));
  await later(2_000);
  expect(sheet()).toContain(`${GROUP(t).replaceAll(":", "\\:")}"]:not(:has([data-timeline-row-id]))::before`);
});

test("words that a report has cut into are put above it", async () => {
  const [t, w, c, next] = [THOUGHT("t"), THOUGHT("w"), "main:turn:cmd", "main:turn:cmd2"];
  const report = line("main:report", "An agent has finished");
  let runs: Run[] = [{ ids: [t, c], words: [null, null], open: true }];
  await chat(() => ({ off: false, runs }));
  await draw(line(GROUP(t), "Ran a command") + live("Второе сообщение"));
  await later(3_000);
  await draw(line(GROUP(t), "Ran a command") + report + live("Второе сообщение, длинное"));
  await later(3_000);
  expect(sheet()).not.toContain("Второе");
  // Nothing changes in the closed group itself; bb knows the words a moment later.
  await draw(line(GROUP(t), "Ran a command") + report + line(next, "Running"));
  await later(200);
  runs = [{ ids: [t, c, w], words: [null, null, "Второе сообщение, длинное"], open: true }, { ids: [next], words: [null], open: true }];
  await later(1_200);
  expect(sheet()).toContain(`${GROUP(t).replaceAll(":", "\\:")}"]:not(:has([data-timeline-row-id]))::before`);
  expect(sheet()).toContain("Второе сообщение, длинное");
});

test("a thought mistaken for words is taken back", async () => {
  const [t, w] = [THOUGHT("t"), THOUGHT("w")];
  await chat(() => ({ off: false, runs: [{ ids: [t, w], words: [null, null], open: true }] }));
  await draw(line(t, "Thought") + live("Then again"));
  await draw(line(t, "Thought") + line(w, "Thought"));
  expect(sheet()).toContain("Then again");
  await later(200);
  expect(sheet()).not.toContain("Then again");
});

test("a chat that stands still is not asked again and again", async () => {
  const g = GROUP(THOUGHT("t"));
  const { asked } = await chat(() => ({ off: false, runs: [{ ids: [THOUGHT("t")], words: [null], open: true }] }));
  await draw(line(g, "Working"));
  await later(60_000);
  expect(asked).toHaveLength(2);
  // While it works, once a second at most.
  for (let i = 0; i < 40; i++) {
    await draw(line(g, `Working ${i}`));
    await later(100);
  }
  expect(asked.length).toBeGreaterThan(2);
  expect(asked.length).toBeLessThanOrEqual(8);
});

test("a window out of sight asks nothing and catches up on return", async () => {
  const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const { asked } = await chat(() => ({ off: false, runs: [{ ids: [THOUGHT("w")], words: ["Нашёл"], open: false }] }));
  await draw(line(GROUP(THOUGHT("w")), "Thought"));
  await later(5_000);
  expect(asked).toEqual([]);
  seen.mockReturnValue("visible");
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  await later(200);
  expect(sheet()).toContain("Нашёл");
  seen.mockRestore();
});

test("rows that nobody knows are given up, also when the server fails", async () => {
  for (const answer of [() => ({ off: false, runs: [] }), () => { throw new Error("no such chat"); }]) {
    const { asked, ui } = await chat(answer);
    for (let i = 0; i < 60; i++) {
      await draw(line(THOUGHT("inner"), `Thought ${i}`));
      await later(1_000);
    }
    expect(asked).toHaveLength(3);
    ui.lifecycle.unmount();
  }
});

test("other agents' thoughts are left alone, and the switch turns all of it off", async () => {
  const { asked, ui } = await chat(() => ({ off: true, runs: [] }));
  for (let i = 0; i < 5; i++) {
    await draw(line(THOUGHT(`t${i}`), "Thought") + live("Смотрю таблицу"));
    await later(6_000);
  }
  expect(asked).toEqual([]);
  expect(isWriting()).toBe(false);
  ui.lifecycle.unmount();
  localStorage.setItem("bb-plugin-workspace-ui:words-between", "false");
  const second = await chat(() => ({ off: false, runs: [] }));
  await draw(line(THOUGHT("x"), "Thought"));
  await later(6_000);
  expect(second.asked).toEqual([]);
});
