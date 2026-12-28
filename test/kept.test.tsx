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
async function chat(over: { role?: string; before?: string[] } = {}) {
  // Each chat of its own: what is known of one message is kept.
  const turn = `t${++n}`;
  const id = (item: string) => `main:assistant:kind:assistant|turn:${turn}|parent:root|item:${item}`;
  const said = (item: string, messageSeq: number) => ({ id: id(item), messageSeq, role: "assistant" as const, preview: item, senderThreadId: null, attachmentSummary: null });
  const asked = vi.fn(async (_: any) => ({
    rows: [
      { id: "s", kind: "conversation", role: "user", initiator: "system", text: "[bb system]" },
    ].flatMap((report) => [{ id: id("one"), kind: "conversation", role: "assistant", text: "Вот **ответ** для вас" }, report]),
    olderCursor: null,
  }));
  const app = await loadPluginApp(() => import("../app"));
  const slot = app.messageMetadata.find((m) => m.id === "kept")!;
  const outline = { user: [], assistant: [...(over.before ?? []).map((b, i) => said(b, i + 5)), said("two", 20)] };
  const message = { id: id("two"), threadId: "main", messageSeq: 20, createdAt: 1, turnId: turn, role: over.role ?? "assistant", initiator: "system" };
  const ui = renderSlot(slot as any, { message } as any, { conversationOutlines: { main: outline }, sdk: { threads: { timelineTurnSummaryDetails: asked } } } as any);
  const again = async (ms = 0) => {
    for (let i = 0; i < 2; i++) await act(async () => ui.lifecycle.rerender(createElement(slot.component as any, { message: { ...message } })));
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
