import { expect,test, beforeEach, afterEach } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createResults } from "../made";
import { partsOf, joined } from "../results";
let root: string, work: string, file: string;
beforeEach(async()=>{
  root = await mkdtemp(join(tmpdir(),"out-"));
  work = join(root,"project"); await mkdir(work);
  file = join(root,"final.pdf");
  await writeFile(file,"external");
  await writeFile(join(work,"final.pdf"),"local");
});
afterEach(async()=>{await rm(root,{force:true,recursive:true});});
const note = () => ({type:"agentMessage",text:"Указан путь `" + file + "`."});
const cmd = (command:string) => ({type:"commandExecution",command,cwd:work,approvalStatus:null,status:"completed"});
const family = (events:Record<string,unknown[]>)=>{
  const threads={
    list: async ({archived,threadIds}:any) => archived ? [] : threadIds.map((id:string)=>({
      id,createdAt:1,environmentPath:work,parentThreadId:id==="child"?"parent":null,
      status:"idle",updatedAt:123,
    })),
    events:{list:async ({threadId}:any)=>(events[threadId]??[]).map((item,i)=>({seq:i+1,createdAt:i+1,data:{item}}))}
  };
  return createResults({sdk:{threads},http:{route(){}},server:{experimental_dataDir:root}} as any);
};

test("a parent naming its agent's result still finds it across the 100-chat boundary", async()=>{
  const {find}=family({parent:[note()],child:[cmd("cp a.pdf "+file)]});
  const all=["parent",...Array.from({length:99},(_,i)=>"other"+i),"child"];
  const rows=all.map((id,i)=>({id,createdAt:i,status:"idle",latestAttentionAt:0,activity:{},parentThreadId:id==="child"?"parent":null}));
  expect((await find(["parent","child"])).map(f=>f.path)).toEqual([file]);
  const parts=partsOf(rows as any);
  const output=joined(await Promise.all(parts.map(p=>find(p.key.split(",")))));
  expect(output.map(f=>f.path)).toEqual([file]);
});
test("a successful relative fileChange cannot claim a different external PDF",async()=>{
  const {find}=family({parent:[{type:"fileChange",status:"completed",changes:[{kind:"add",path:"final.pdf"}]},note()]});
  expect(await find(["parent"])).toEqual([]);
});
test("cd inside a subshell does not move the enclosing command's cwd",async()=>{
  const {find}=family({parent:[cmd("(cd .. && pwd); cp draft.pdf final.pdf"),note()]});
  expect(await find(["parent"])).toEqual([]);
});
test("printing a path without touching that file cannot make it a result",async()=>{
  const {find}=family({parent:[cmd('echo "' + file + '"'),note()]});
  expect(await find(["parent"])).toEqual([]);
});
