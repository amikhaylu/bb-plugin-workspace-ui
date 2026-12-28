// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { createElement, Fragment } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";

const said = (id: string, messageSeq: number) => ({ id, messageSeq, role: "assistant" as const, preview: id, senderThreadId: null, attachmentSummary: null });
const report = (id: string, messageSeq: number, words = "Нашёл **две** ошибки") => ({ id, messageSeq, role: "user" as const, preview: `[bb system] @thread:thr_a completed: ${words}`, senderThreadId: null, attachmentSummary: null });
const typed = (id: string, messageSeq: number) => ({ ...report(id, messageSeq), preview: "Мой вопрос" });

const TEXT = "Важное сообщение чата, которое надо успеть прочитать";
/** The chat as bb draws it: where a message stands and how tall it is, in a
 * window with 456 pixels above the composer (400 of them free of the button). */
const spot = { top: 0, height: 100 };
/** Other messages, by id: how far they are from the top. */
const spots: Record<string, number> = {};
let scrolled = 0;
/** What bb does with a move that no wheel, finger or key has announced. */
let stubborn = false;
let wheeled = false;
const box = () => document.querySelector<HTMLElement>("[data-page-scroll-viewport]")!;
const row = () => document.querySelector<HTMLElement>("[data-timeline-row-id=said-2]")!;
const hand = (kind = "wheel", on: Element = row()) => act(async () => void on.dispatchEvent(new Event(kind, { bubbles: true })));
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<main><div data-page-scroll-viewport><div data-timeline-row-id="said-2">${TEXT}</div><textarea></textarea><div data-scroll-footer></div></div></main>`;
  Object.assign(spot, { top: 0, height: 100 });
  delete spots["said-3"];
  scrolled = 0;
  stubborn = wheeled = false;
  box().addEventListener("wheel", () => (wheeled = true));
  Object.defineProperty(box(), "scrollTop", {
    get: () => scrolled,
    set: (to: number) => {
      if (stubborn || !wheeled) return;
      spot.top -= to - scrolled;
      scrolled = to;
      wheeled = false;
    },
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rect = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect;
    if (this.hasAttribute("data-scroll-footer")) return rect(456, 100);
    const other = spots[this.getAttribute("data-timeline-row-id") ?? ""];
    if (other !== undefined) return rect(other, 60);
    return this.hasAttribute("data-timeline-row-id") ? rect(spot.top, spot.height) : rect(0, 556);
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
  const found = app.threadRails.find((r) => r.id === "unread")!;
  // The button stands on the plate of the team; here it is beside the watch.
  const { UnreadNote } = await import("../keep");
  const both = (p: any) => createElement(Fragment, null, createElement(found.component as any, p), createElement(UnreadNote, { threadId: "main" }));
  const rail = { ...found, component: both };
  const outline = { user: [typed("q", 1)], assistant: [said("said-1", 2), said("said-2", 5)] } as { user: ReturnType<typeof typed>[]; assistant: ReturnType<typeof said>[] };
  const view = { visibleMessageIds: ["said-2"], atLatest: true };
  const props = { threadId: "main", projectId: "p", environment: null, visible: true } as any;
  const ui = renderSlot(rail as any, props, { conversationOutlines: { main: outline }, timelineViewport: view } as any);
  // The stand-in for bb gives a changed list only to the second drawing.
  const draw = () => act(async () => ui.lifecycle.rerender(createElement(rail.component as any, { ...props })));
  const again = async (ms: number) => {
    await draw();
    await draw();
    await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  };
  return { ui, outline, view, again, went: () => ui.inspection.navigateCalls.map((c) => JSON.stringify(c)).join() };
}

test("words that are not read yet stop at the upper edge when an agent finishes", async () => {
  const { outline, view, again, went } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = 40;
  await again(500);
  expect(scrolled).toBe(0);
  spot.top = -60;
  await again(500);
  expect([spot.top, scrolled]).toEqual([0, -60]);
  expect(went()).toBe("");
  // After that the user moves the chat, and nothing pulls it back.
  view.atLatest = false;
  await again(500);
  await hand();
  spot.top = -80;
  await again(3_000);
  expect(spot.top).toBe(-80);
});

test("a message that is still being written stays when an agent finishes in the middle of it", async () => {
  const { outline, view, again } = await chat();
  // Its first line has been read long ago.
  await again(20_000);
  outline.user = [...outline.user, report("r", 8)];
  await again(500);
  row().textContent = TEXT.repeat(6);
  spot.height = 300;
  await again(500);
  spot.top = -200;
  await again(250);
  expect(spot.top).toBe(0);
  view.atLatest = false;
  // It outgrows the window: what is being written stays in sight, not the beginning.
  row().textContent = TEXT.repeat(12);
  spot.height = 700;
  await again(500);
  expect(spot.top + spot.height).toBe(400);
  // The chat comes to its end by itself, for something under it was folded up.
  view.atLatest = true;
  await again(500);
  spot.top -= 150;
  await again(250);
  expect(spot.top + spot.height).toBe(400);
});

test("once it is read, the next message is held in its turn", async () => {
  const { outline, view, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  await again(9_000);
  expect(scrolled).toBe(-60);
  row().setAttribute("data-timeline-row-id", "said-3");
  view.visibleMessageIds = ["said-3"];
  outline.assistant = [...outline.assistant, said("said-3", 9)];
  await again(500);
  outline.user = [...outline.user, report("r2", 12)];
  spot.top = -90;
  await again(500);
  expect(spot.top).toBe(0);
});

test("a message taller than the window is not thrown back to its beginning", async () => {
  Object.assign(spot, { top: -500, height: 880 });
  const { outline, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  await again(500);
  expect(scrolled).toBe(0);
  spot.top = -700;
  await again(250);
  expect(spot.top + spot.height).toBe(380);
});

test("a chat that will not let go of its end is not fought with", async () => {
  const { outline, again, went } = await chat();
  stubborn = true;
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  let moves = 0;
  box().addEventListener("wheel", () => moves++);
  await again(3_000);
  expect(moves).toBe(4);
  expect(went()).toBe("");
});

test("the button leads to a message that is still being written", async () => {
  const { ui, outline, view, again, went } = await chat();
  await again(500);
  row().insertAdjacentHTML("afterend", '<div data-timeline-row-id="said-3">Агент прислал</div>');
  outline.user = [...outline.user, report("r", 8)];
  outline.assistant = [...outline.assistant, said("said-3", 11)];
  spots["said-3"] = 700;
  view.atLatest = false;
  await again(500);
  await act(async () => ui.container.querySelector<HTMLElement>("button.ws-unread")!.click());
  expect(scrolled).toBe(684);
  expect(went()).toBe("");
});

test("nothing is held when the words are read", async () => {
  const { outline, again } = await chat();
  await again(8_000);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  await again(1_000);
  expect(scrolled).toBe(0);
});

test("nothing is held when the user wrote after the report", async () => {
  const { outline, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8), typed("q2", 9)];
  spot.top = -60;
  await again(1_000);
  expect(scrolled).toBe(0);
});

test("the user goes to the end, and the chat follows it again", async () => {
  const { outline, view, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  await again(500);
  expect(scrolled).toBe(-60);
  view.atLatest = false;
  await again(500);
  await hand("pointerdown");
  spot.top = -300;
  view.atLatest = true;
  await again(3_000);
  expect(spot.top).toBe(-300);
});

test("typing in the chat lets nothing go", async () => {
  const { outline, view, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  await again(500);
  view.atLatest = false;
  await hand("keydown", document.querySelector("textarea")!);
  view.atLatest = true;
  spot.top = -60;
  await again(500);
  expect(spot.top).toBe(0);
});

test("switched off, it holds nothing", async () => {
  localStorage.setItem("bb-plugin-workspace-ui:keep-unread", "false");
  const { outline, again } = await chat();
  await again(500);
  outline.user = [...outline.user, report("r", 8)];
  spot.top = -60;
  await again(1_000);
  expect(scrolled).toBe(0);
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

test("the restored message is on screen but the new reply below it is not", async () => {
  const {ui,outline,view,again}=await chat();
  await again(500);
  // bb places the metadata above the words inside the final timeline row.
  const final=row();
  final.dataset.timelineRowId="said-3";
  final.innerHTML='<div data-ws-kept="said-2">'+TEXT+'</div><p>Новые слова</p>';
  const rect=(top:number,bottom:number)=>({top,bottom,height:bottom-top} as DOMRect);
  final.getBoundingClientRect=()=>rect(0,670);
  final.firstElementChild!.getBoundingClientRect=()=>rect(0,610);
  final.lastElementChild!.getBoundingClientRect=()=>rect(610,670);
  view.visibleMessageIds=["said-3"];
  view.atLatest=false;
  outline.user=[...outline.user,report("r",8)];
  outline.assistant=[...outline.assistant,said("said-3",10)];
  await again(1000);
  expect(ui.container.querySelector<HTMLButtonElement>("button.ws-unread")?.title).toBe("said-3");
});

test("a report while the user is away must leave a way back to unread text even when the visible row is only work", async () => {
  const {ui,outline,view,again}=await chat();
  await again(500);
  // User's wheel cancels automatic holding. A command now fills the viewport.
  await hand();
  spot.top=-500;
  view.visibleMessageIds=[];
  view.atLatest=false;
  outline.user=[...outline.user,report("r",8)];
  await again(1500);
  expect(ui.container.querySelector<HTMLButtonElement>("button.ws-unread")?.title).toBe("said-2");
});

/** Words of one turn, as bb names them. */
const word = (turn: string, item: number, messageSeq: number) => said(`main:assistant:kind:assistant|turn:${turn}|parent:root|item:i${item}`, messageSeq);
const press = (ui: { container: HTMLElement }) => act(async () => ui.container.querySelector<HTMLElement>("button.ws-unread")!.click());

test("words that bb has folded are not new messages, and the button goes on to the answer bb has not drawn yet", async () => {
  const { ui, outline, view, again, went } = await chat();
  Object.defineProperty(box(), "clientHeight", { value: 500 });
  await again(8_000);
  view.atLatest = false;
  outline.assistant = [...outline.assistant, word("t2", 1, 8), word("t2", 2, 9), word("t2", 3, 12)];
  await again(500);
  // Three were written, two of them on the way to the third.
  expect(ui.container.querySelector("button.ws-unread")!.textContent).toBe("New message below");
  const id = outline.assistant.at(-1)!.id;
  box().addEventListener("wheel", () => {
    if (scrolled < 1_000 || document.querySelector(`[data-timeline-row-id="${id}"]`)) return;
    row().insertAdjacentHTML("afterend", `<div data-timeline-row-id="${id}">Ответ</div>`);
    spots[id] = 300;
  });
  await press(ui);
  await again(500);
  expect(document.querySelector(`[data-timeline-row-id="${id}"]`)).not.toBeNull();
  expect(scrolled).toBeGreaterThan(1_000);
  expect(went()).toBe("");
  delete spots[id];
});

test("a message that is nowhere in the chat is let go, and bb is not asked for it", async () => {
  const { ui, outline, view, again, went } = await chat();
  Object.defineProperty(box(), "clientHeight", { value: 500 });
  await again(8_000);
  view.atLatest = false;
  outline.assistant = [...outline.assistant, word("t2", 1, 8)];
  await again(500);
  // The chat is at its end already.
  stubborn = true;
  await press(ui);
  await again(1_000);
  expect(ui.container.querySelector("button.ws-unread")).toBeNull();
  expect(went()).toBe("");
});

test("the user's hand stops the chat on its way", async () => {
  const { ui, outline, view, again } = await chat();
  Object.defineProperty(box(), "clientHeight", { value: 500 });
  await again(8_000);
  view.atLatest = false;
  outline.assistant = [...outline.assistant, word("t2", 1, 8)];
  await again(500);
  await press(ui);
  await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
  await hand("touchmove");
  const at = scrolled;
  await again(1_000);
  expect(at).toBeGreaterThan(0);
  expect(scrolled).toBe(at);
});

test("not found further up, the chat goes back to where it was", async () => {
  const { ui, outline, view, again, went } = await chat();
  Object.defineProperty(box(), "clientHeight", { value: 500 });
  await again(500);
  await hand();
  scrolled = 700;
  spot.top = -500;
  view.visibleMessageIds = [];
  view.atLatest = false;
  outline.user = [...outline.user, report("r", 8)];
  await again(500);
  const note = ui.container.querySelector<HTMLElement>("button.ws-unread")!;
  expect(note.title).toBe("said-2");
  // bb folds it at this very moment, and the chat ends at the top.
  row().remove();
  box().addEventListener("wheel", (e) => (stubborn = (e as WheelEvent).deltaY < 0 && scrolled <= 200));
  await act(async () => note.click());
  await again(1_000);
  expect(scrolled).toBe(700);
  expect(went()).toBe("");
});
