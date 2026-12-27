// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";

const said = (id: string, messageSeq: number) => ({ id, messageSeq, role: "assistant" as const, preview: id, senderThreadId: null, attachmentSummary: null });
const report = (id: string, messageSeq: number, words = "Нашёл **две** ошибки") => ({ id, messageSeq, role: "user" as const, preview: `[bb system] @thread:thr_a completed: ${words}`, senderThreadId: null, attachmentSummary: null });
const typed = (id: string, messageSeq: number) => ({ ...report(id, messageSeq), preview: "Мой вопрос" });

/** The chat as bb draws it: rows by id, and how far each is from the top. */
const tops: Record<string, number> = {};
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main><div data-page-scroll-viewport><div data-timeline-row-id="said-2">Важное сообщение чата, которое надо успеть прочитать</div></div></main>';
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return { top: tops[this.getAttribute("data-timeline-row-id") ?? ""] ?? 0 } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function chat() {
  const app = await loadPluginApp(() => import("../app"));
  const rail = app.threadRails.find((r) => r.id === "unread")!;
  const outline = { user: [typed("q", 1)], assistant: [said("said-1", 2), said("said-2", 5)] } as { user: ReturnType<typeof typed>[]; assistant: ReturnType<typeof said>[] };
  const view = { visibleMessageIds: ["said-2"], atLatest: true };
  const props = { threadId: "main", projectId: "p", environment: null, visible: true } as any;
  const ui = renderSlot(rail as any, props, { conversationOutlines: { main: outline }, timelineViewport: view } as any);
  const again = (ms: number) => act(async () => { ui.lifecycle.rerender(createElement(rail.component as any, { ...props })); await vi.advanceTimersByTimeAsync(ms); });
  return { ui, outline, view, again, went: () => ui.inspection.navigateCalls.map((c) => JSON.stringify(c)).join() };
}

test("words that are not read yet stop at the upper edge when an agent finishes", async () => {
  const { outline, view, again, went } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  tops["said-2"] = 40;
  await again(500);
  expect(went()).toBe("");
  tops["said-2"] = -60;
  await again(500);
  expect(went()).toContain('"messageSeq":5');
  // Once is enough: after that the user moves the chat.
  view.atLatest = false;
  await again(2_000);
  expect(went().match(/messageSeq/g)).toHaveLength(1);
});

test("nothing is held when the words are read, when the user wrote, or when it is switched off", async () => {
  tops["said-2"] = -60;
  const read = await chat();
  await read.again(8_000);
  read.outline.user = [...read.outline.user, report("r", 8)];
  await read.again(1_000);
  expect(read.went()).toBe("");
  cleanup();
  const wrote = await chat();
  await wrote.again(500);
  wrote.outline.user = [...wrote.outline.user, report("r", 8), typed("q2", 9)];
  await wrote.again(1_000);
  expect(wrote.went()).toBe("");
  cleanup();
  localStorage.setItem("bb-plugin-workspace-ui:keep-unread", "false");
  const off = await chat();
  await off.again(500);
  off.outline.user = [...off.outline.user, report("r", 8)];
  await off.again(1_000);
  expect(off.went()).toBe("");
});

test("under a finished agent stands what it reports", async () => {
  const { ui, outline, again } = await chat();
  outline.user = [...outline.user, report("r:8", 8)];
  await again(0);
  const rules = ui.container.querySelector("style")!.textContent!;
  expect(rules).toContain('[data-timeline-row-id="r\\:8"]');
  expect(rules).toContain('content:"Нашёл две ошибки"');
  expect(rules).not.toContain("Мой вопрос");
});
