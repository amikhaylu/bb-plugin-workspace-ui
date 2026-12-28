import { expect, test } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { merge, moveGroup, renameGroup, dressGroup, moveProject, type Board } from "../board";
import plugin from "../server";
import { createLibrary } from "../library";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const seen:Board = {groups:[{id:"A",name:"A",projects:["1","2"],look:{color:1}},{id:"B",name:"B",projects:[]}],loose:["3"]};

test("a rename in a stale window preserves the group order", () => {
  const kept = moveGroup(seen,"B","A");
  expect(merge(kept,seen,renameGroup(seen,"A","x"))).toEqual(renameGroup(kept,"A","x"));
});
test("adding a project to the end preserves existing projects' order", () => {
  const kept = moveProject(seen,"2","A","1");
  expect(merge(kept,seen,moveProject(seen,"3","A",null))).toEqual(moveProject(kept,"3","A",null));
});
test("changing an emoji preserves the color chosen in another window", () => {
  const kept = dressGroup(seen,"A",{color:2});
  const next = dressGroup(seen,"A",{color:1,emoji:"⭐"});
  expect(merge(kept,seen,next).groups[0]!.look).toEqual({color:2,emoji:"⭐"});
});
test("one malformed look field must not prevent startup", async () => {
  const {bb,harness}=createFakePluginHost({pluginId:"workspace-ui"});
  try {
    await bb.storage.kv.set("looks",{a:{color:2}, b:{constructor:"old"}});
    await plugin(bb);
    expect(await harness.behavior.callRpc("looks_get",null)).toMatchObject({a:{color:2}});
  } finally {await harness.lifecycle.dispose();}
});

async function shelf(run:(arg:any)=>Promise<void>) {
  const root=await mkdtemp(join(tmpdir(),"shelf-"));
  const map=new Map<string,any>();
  let failed=false;
  const kv={
    get:async (key:string)=>structuredClone(map.get(key)),
    set:async (key:string,value:any)=>{if(failed) throw Error("disk full"); map.set(key,structuredClone(value));},
    delete:async (key:string)=>{map.delete(key);}
  };
  const host={storage:{kv,experimental_directory:()=>root},realtime:{publish(){}},sdk:{projects:{list:async()=>[]}}};
  const open=async()=>{const lib=createLibrary(host as any,()=>seen,root);await lib.start();return lib;};
  try {await run({open,map,root,fail:()=>{failed=true;}});}
  finally {await rm(root,{force:true,recursive:true});}
}

test("a failed replacement keeps the old instructions with the old metadata", () => shelf(async ({open,root,fail})=>{
  const lib=await open();
  const file=join(root,"role.md");
  const text=(v:string)=>"---\nname: proof\ndescription: "+v+"\n---\nInstructions "+v;
  await writeFile(file,text("old"));
  await lib.addFile(file,["all"]);
  await writeFile(file,text("new"));
  fail();
  await expect(lib.addFile(file,["all"])).rejects.toThrow("disk full");
  const again=await open();
  expect((await again.list()).items[0].about).toBe("old");
  expect((await again.read("agent","proof","p")).text).toBe(text("old"));
}));
test("a damaged parts list cannot delete the user's stars", () => shelf(async ({open,map})=>{
  const e={id:"a", name:"a", kind:"agent", about:"test", places:["all"], home:null, readers:[], from:null, path:null};
  map.set("library",{parts:["library:abcdef123456","stars"]});
  map.set("library:abcdef123456",[e]);
  map.set("stars",["savedfile"]);
  const lib=await open();
  await lib.place("a",["project:shop"]);
  expect(map.get("stars")).toEqual(["savedfile"]);
}));
test("an invalid element in the index cannot hide the readable parts", () => shelf(async ({open,map})=>{
  const e={id:"a", name:"a", kind:"agent", about:"test", places:["all"], home:null, readers:[], from:null, path:null};
  map.set("library",{parts:["library:abcdef123456",null]});
  map.set("library:abcdef123456",[e]);
  const lib=await open();
  expect((await lib.list()).items.map((item:any)=>item.id)).toEqual(["a"]);
}));
test("one rejected part read cannot prevent the rest of the library loading", () => shelf(async ({open,map})=>{
  const e={id:"a", name:"a", kind:"agent", about:"test", places:["all"], home:null, readers:[], from:null, path:null};
  map.set("library",{parts:["library:abcdef123456","library:000000000000"]});
  map.set("library:abcdef123456",[e]);
  const get=map.get.bind(map);
  map.get=(key:string)=>{if(key==="library:000000000000") throw Error("cannot read part"); return get(key);};
  const lib=await open();
  expect((await lib.list()).items.map((item:any)=>item.id)).toEqual(["a"]);
}));
test("concurrent insertions cannot persist project 501 in the same group",async()=>{
  const {bb,harness}=createFakePluginHost({pluginId:"workspace-ui"});
  try {
    const ids=Array.from({length:499},(_,i)=>'p'+i);
    const before={groups:[{id:"A",name:"A",projects:ids}],loose:["x","y"]};
    await bb.storage.kv.set("board",before);
    await plugin(bb);
    const write=(id:string)=>harness.behavior.callRpc("board_set",{seen:before,next:moveProject(before,id,"A",null)});
    await write("x");
    await expect(write("y")).rejects.toThrow();
    expect(await bb.storage.kv.get("board")).toEqual(moveProject(before,"x","A",null));
  } finally {await harness.lifecycle.dispose();}
});
