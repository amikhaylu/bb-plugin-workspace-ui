// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FilesSide } from "../files";
import { useResults, forgetResults } from "../results";
import { usePulses, forget } from "../crewdata";
import { setPick } from "../follow";
const thread=(id:string,status="idle")=>({id,status,latestAttentionAt:1,createdAt:1,
  activity:{backgroundCommands:0,backgroundAgents:0,workflows:0},
  environment:{id}, displayTitle:id} as any);
beforeEach(async()=>{await loadPluginApp(()=>import("../app")); setPick("ru");forgetResults(); forget(); vi.useFakeTimers();});
afterEach(()=>{cleanup(); vi.useRealTimers(); vi.restoreAllMocks();});
const tick=(ms=0)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms);});
const slot=(component:any,props:any,options:any)=>renderSlot({id:"test",component} as any, props,options);

test("a late paths response for a previous environment cannot erase the current file tree",async()=>{
  let finish!:(data:any)=>void;
  const list=(path:string)=>({paths:[{path}],truncated:false});
  const paths=({environmentId}:any)=>environmentId==="a"?new Promise(r=>{finish=r;}):Promise.resolve(list("b.txt"));
  const Panel=({id}:any)=><FilesSide thread={thread(id)} place={undefined} base={null} count={0}/>;
  const ui=slot(Panel,{id:"a"},{sdk:{environments:{paths},plugins:{callRpc:async()=>({files:[]})}}});
  await tick();
  await act(async()=>ui.lifecycle.rerender(<Panel id="b"/>));
  await tick();
  expect(ui.container.textContent).toContain("b.txt");
  await act(async()=>finish(list("a.txt")));
  expect(ui.container.textContent).toContain("b.txt");
});

const Gallery=({status}:any)=><span>{useResults([thread("t",status)])?.map(f=>f.name).join()??"loading"}</span>;
const results=[{id:"f",name:"result.pdf",threads:["t"],label:"",path:"/work/result.pdf",at:10}];
test("results for an idle thread load on return to a hidden window",async()=>{
  const visible=vi.spyOn(document,"visibilityState","get").mockReturnValue("hidden");
  const ui=slot(Gallery,{status:"idle"},{rpc:{results:()=>results}});
  await tick(2000);
  visible.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  await tick(60000);
  expect(ui.container.textContent).toBe("result.pdf");
});
test("the active request cannot overwrite the finished chat's results",async()=>{
  let finish!:(x:any)=>void;
  const fetch=vi.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue(results);
  const ui=slot(Gallery,{status:"active"},{rpc:{results:fetch}});
  await tick(500);
  await act(async()=>ui.lifecycle.rerender(<Gallery status="idle"/>));
  await tick(500);
  expect(ui.container.textContent).toBe("result.pdf");
  await act(async()=>finish([]));
  await tick(30000);
  expect(ui.container.textContent).toBe("result.pdf");
});
test("a request slower than the polling interval does not replace newer agent work",async()=>{
  let finish!:(x:any)=>void;
  const pulse=(what:string)=>({t:{steps:[{what}],todos:null}});
  const load=vi.fn().mockImplementationOnce(()=>new Promise(r=>{finish=r;})).mockResolvedValue(pulse("new"));
  const t=thread("t","active");
  const Panel=()=> <span>{usePulses([t])(t)?.steps[0]?.what}</span>;
  const ui=slot(Panel,{},{rpc:{crew_pulse:load}});
  await tick(8500);
  expect(ui.container.textContent).toBe("new");
  await act(async()=>finish(pulse("old")));
  expect(ui.container.textContent).toBe("new");
});

test("Ctrl+Tab from compose does not reopen the only tab after it was closed",async()=>{
  localStorage.clear();
  const app=await loadPluginApp(()=>import("../app"));
  const {besideTab}=await import("../tabs");
  const t={...thread("main"),projectId:"p",parentThreadId:null,providerId:"codex",experimental_statusChangedAt:1,href:"/threads/main"};
  const ui=renderSlot(app.threadHeaderTitles[0]!,{threadId:"main",projectId:"p",environment:null},{
    sidebarThreads:{status:"ready",threads:[t],projects:[{id:"p",name:"project",isPersonal:false,href:"",settingsHref:""}],sections:[]},
    rpc:{looks_get:()=>({}),helper_get:()=>({threadId:null}),roles_get:()=>({})}
  } as any);
  await tick();
  expect(besideTab(null,1)).toBe("main");
  await act(async()=>ui.getByLabelText("Закрыть вкладку: main").click());
  expect(JSON.parse(localStorage.getItem("bb-plugin-workspace-ui:tabs")!)).toEqual([]);
  ui.unmount();
  expect(besideTab(null,1)).toBeNull();
});
