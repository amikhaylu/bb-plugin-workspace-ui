// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});
let n = 0;
async function chat(over: { role?: string; before?: string[]; pages?: number; fails?: number } = {}) {
  // Each chat of its own: what is known of one message is kept.
  const turn = `t${++n}`;
  const id = (item: string) => `main:assistant:kind:assistant|turn:${turn}|parent:root|item:${item}`;
  const said = (item: string, messageSeq: number) => ({ id: id(item), messageSeq, role: "assistant" as const, preview: item, senderThreadId: null, attachmentSummary: null });
  let failed = 0;
  const asked = vi.fn(async ({ beforeCursor }: any) => {
    if (failed++ < (over.fails ?? 0)) throw new Error("no connection");
    const page = Number(beforeCursor ?? 1);
    if (page < (over.pages ?? 1)) return { rows: Array.from({ length: 200 }, (_, i) => ({ id: `c${page}-${i}`, kind: "work" })), olderCursor: `${page + 1}` };
    return {
      rows: [
        { id: id("one"), kind: "conversation", role: "assistant", text: "Вот **ответ** для вас" },
        { id: "s", kind: "conversation", role: "user", initiator: "system", text: "[bb system]" },
      ],
      olderCursor: null,
    };
  });
  const app = await loadPluginApp(() => import("../app"));
  const slot = app.messageMetadata.find((m) => m.id === "kept")!;
  const outline = { user: [], assistant: [...(over.before ?? []).map((b, i) => said(b, i + 5)), said("two", 20)] };
  const message = { id: id("two"), threadId: "main", messageSeq: 20, createdAt: 1, turnId: turn, role: over.role ?? "assistant", initiator: "system" };
  const ui = renderSlot(slot as any, { message } as any, { conversationOutlines: { main: outline }, sdk: { threads: { timelineTurnSummaryDetails: asked } } } as any);
  const again = async (ms = 0, other = {}) => {
    for (let i = 0; i < 2; i++) await act(async () => ui.lifecycle.rerender(createElement(slot.component as any, { message: { ...message, ...other } })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  };
  const fold = () => {
    document.body.insertAdjacentHTML("beforeend", `<main><div data-timeline-row-id="main:${turn}:turn"></div></main>`);
    outline.assistant = [...outline.assistant];
  };
  await again();
  return { ui, asked, outline, again, fold, kept: () => ui.container.querySelector<HTMLElement>("[data-ws-kept]"), css: () => ui.container.querySelector("style")?.textContent ?? "", id };
}

test("an answer folded away with an agent's report stands above the words that came later", async () => {
  const { asked, again, fold, kept, css, id } = await chat();
  // Nothing is folded in this chat, so nothing is asked.
  await again(1_000);
  expect(asked).not.toHaveBeenCalled();
  fold();
  await again(500);
  await again();
  expect(asked.mock.calls.map(([a]) => [a.sourceSeqStart, a.sourceSeqEnd])).toEqual([[1, 19]]);
  expect(kept()!.dataset.wsKept).toBe(id("one"));
  expect(kept()!.textContent).toContain("ответ");
  // Never beside the very same message, should bb draw it.
  expect(css()).toContain(":not(:has(");
});

test("words that are about to be folded are asked for in time, and wait for it out of sight", async () => {
  const { asked, kept, css, again, fold } = await chat({ before: ["one"] });
  expect(asked).toHaveBeenCalledTimes(1);
  expect(kept()!.style.display).toBe("none");
  expect(css()).toMatch(/:has\([^)]*:turn/);
  fold();
  await again(500);
  expect(css()).not.toMatch(/^:is[^:]*:has/);
});

test("the user's own message and a report have nothing above them", async () => {
  const { asked, again, fold, kept } = await chat({ role: "user" });
  fold();
  await again(500);
  expect(asked).not.toHaveBeenCalled();
  expect(kept()).toBeNull();
});

test("an answer far above, behind hours of work, is found too", async () => {
  const { asked, again, fold, kept } = await chat({ pages: 12 });
  fold();
  await again(500);
  await again();
  expect(asked).toHaveBeenCalledTimes(12);
  expect(kept()!.textContent).toContain("ответ");
});

test("a lost connection is not the end: it is asked again", async () => {
  const { again, fold, kept } = await chat({ fails: 2 });
  fold();
  await again(500);
  expect(kept()).toBeNull();
  await again(4_000);
  await again();
  expect(kept()!.textContent).toContain("ответ");
});

test("the line of a turn that bb draws late is noticed", async () => {
  const { asked, again, kept } = await chat();
  await again(1_000);
  document.body.insertAdjacentHTML("beforeend", `<main><div data-timeline-row-id="main:t${n}:turn"></div></main>`);
  expect(asked).not.toHaveBeenCalled();
  await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  expect(kept()!.textContent).toContain("ответ");
});

test("one message never shows what stood above another", async () => {
  const { again, fold, kept } = await chat();
  fold();
  await again(500);
  await again();
  expect(kept()).not.toBeNull();
  await again(0, { id: "main:assistant:kind:assistant|turn:other|parent:root|item:x", turnId: "other" });
  expect(kept()).toBeNull();
});
