// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});
const tick = (ms = 0) => act(async () => {await vi.advanceTimersByTimeAsync(ms);});
let n = 0;

async function session(two = false, line = ":turn") {
  const turn = "folded" + ++n;
  const app = await loadPluginApp(() => import("../app"));
  const slot = app.messageMetadata.find((m) => m.id === "kept")!;
  const id = (item: string) => `main:assistant:kind:assistant|turn:${turn}|parent:root|item:${item}`;
  const report = {id:"r",kind:"conversation",role:"user",initiator:"system",systemMessageKind:"child-completed"};
  const a = {id:id("a"),kind:"conversation",role:"assistant",text:"Первый готовый ответ"};
  const b = {...a, id:id("b"), text:"Второй готовый ответ"};
  const first = {rows:[a,report],olderCursor:null};
  const page = async ({sourceSeqEnd}:any) => sourceSeqEnd < 30 ? first : {rows:[a,report,b,{...report,id:"r2"}],olderCursor:null};
  const main = document.createElement("main");
  document.body.append(main);
  const fold = () => main.insertAdjacentHTML("afterbegin", `<div data-timeline-row-id="main:${turn}${line}">Worked for</div>`);
  // This is an older turn. Both slots receive the same complete outline,
  // with a later reply in another turn, so prefetch is not active.
  const messages = [id("a"),id("b"),...(two?[id("c")]:[]),"main:assistant:kind:assistant|turn:later|item:d"]
    .map((id,i)=>({id,role:"assistant",messageSeq:[10,20,40,60][i],preview:id,senderThreadId:null,attachmentSummary:null}));
  const mount = (item:string, seq:number, read:typeof page = page) => {
    const message = {id:id(item),threadId:"main",turnId:turn,messageSeq:seq,createdAt:1,role:"assistant"};
    const ui = renderSlot(slot as any, {message} as any, {
      conversationOutlines: {main:{user:[], assistant:messages}},
      sdk:{threads:{timelineTurnSummaryDetails:read}}
    } as any);
    ui.container.dataset.timelineRowId = id(item);
    main.append(ui.container);
    return ui;
  };
  // Match the actual selectors written by Kept. jsdom does not implement full CSS layout.
  const copies = () => {
    const selectors = Array.from(main.querySelectorAll("style")).flatMap(s => s.textContent!.split("\n").map(line => line.split("{")[0]!));
    return Array.from(main.querySelectorAll("[data-ws-kept]")).filter(node => selectors.some(s => node.matches(s))).map(node => node.textContent);
  };
  return {mount, fold, main, page, copies, a};
}

// bb numbers the lines of a turn that the user has written into.
test.each([":turn", ":turn:0", ":turn:1"])("one copy when folded under %s, none next to the original", async (line) => {
  const s = await session(false, line);
  s.fold(); s.mount("b",20); await tick();
  expect(s.copies()).toEqual([s.a.text]);
  s.main.insertAdjacentHTML("afterbegin", `<div data-timeline-row-id="${s.a.id}"></div>`);
  expect(s.copies()).toEqual([]);
});

test("overlapping history above two mounted messages must not repeat the same answer", async () => {
  const s = await session(true);
  s.fold(); s.mount("b",20); s.mount("c",40); await tick();
  expect(s.copies()).toEqual([s.a.text]);
});

test("late fold after the last poll still restores an older turn", async () => {
  const s = await session();
  s.mount("b",20);
  await tick(16_000); s.fold(); await tick(30_000);
  expect(s.copies()).toEqual([s.a.text]);
});

test("unmounted request finishing before remounted slot detects fold cannot swallow the answer", async () => {
  const s = await session();
  let resolve!: (p:Awaited<ReturnType<typeof s.page>>) => void;
  const pending = new Promise<Awaited<ReturnType<typeof s.page>>>(r => {resolve=r;});
  const read = vi.fn(() => pending);
  s.fold(); const old = s.mount("b",20,read); await tick();
  expect(read).toHaveBeenCalledOnce();
  old.unmount();
  s.main.firstElementChild!.remove();
  s.mount("b",20);
  await act(async () => {resolve(await s.page({sourceSeqEnd:19}));});
  s.fold(); await tick(2000);
  expect(s.copies()).toEqual([s.a.text]);
});

test("reconnect between an answer and the agent's report is not a command", async () => {
  const s = await session();
  s.fold();
  s.mount("b",20,async args => {
    const data = await s.page(args);
    const reconnect = {id:"svc",kind:"system",systemKind:"reconnect",status:"completed"};
    return {...data, rows:[s.a,reconnect,...data.rows.slice(1)]} as typeof data;
  });
  await tick();
  expect(s.copies()).toEqual([s.a.text]);
});

test("a turn that is unfolded again keeps no copy, and one opened by hand shows its own rows", async () => {
  const s = await session();
  s.fold(); s.mount("b",20); await tick();
  expect(s.copies()).toEqual([s.a.text]);
  // Unfolded: the rows of the turn stand where the line stood.
  s.main.firstElementChild!.remove();
  s.main.insertAdjacentHTML("afterbegin", '<div data-timeline-row-id="work"></div>');
  await tick(1000);
  expect(s.copies()).toEqual([]);
  s.main.firstElementChild!.remove();
  s.fold();
  await tick(1000);
  expect(s.copies()).toEqual([s.a.text]);
  // Opened by hand, the line holds the message itself.
  s.main.firstElementChild!.append(s.main.lastElementChild!);
  await tick(1000);
  expect(s.copies()).toEqual([]);
});

test("an answer on page 60 survives",async()=>{
  const s=await session();
  s.fold();
  let pages=0;
  s.mount("b",20,async args=>{
    if(++pages===60) return s.page(args);
    return {rows:[{kind:"work",id:"w"+pages}],olderCursor:"cursor"+pages} as any;
  });
  await tick();
  expect(pages).toBe(60);
  expect(s.copies()).toEqual([s.a.text]);
});
