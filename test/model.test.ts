import { plural, setLang } from "../lang";
import assert from "node:assert"; import { test } from "vitest";
import { ago, buildTree, descendants, groupByPlace, isNews, needsYou, stateOf } from "../model";
import { explain, nextStep } from "../branch";

setLang("ru");
test("model", () => {
const t=(id:string,p:string|null=null,x:any={})=>({id,projectId:"a",parentThreadId:p,status:"idle",activity:{workflows:0,backgroundAgents:0,backgroundCommands:0},indicator:"none",queuedWork:"none",isUnread:false,isPinned:false,latestAttentionAt:0,experimental_statusChangedAt:0,createdAt:0,environment:null,...x}) as any;
const tr=buildTree([t("r"),t("c","r"),t("w","r",{status:"active"}),t("g","c"),t("orphan","zz"),t("x","y"),t("y","x"),t("z","x")]);
assert.deepEqual(tr.roots.map(r=>r.id).sort(),["orphan","r","x","y"]);
assert.deepEqual(tr.children.get("r")!.map(r=>r.id),["w","c"]);
assert.equal(descendants(tr,"r").length,3); assert.equal(descendants(tr,"x").length,1);
const e=(id:string,b:string|null,w:boolean)=>({environment:{id,branchName:b,isWorktree:w,name:null}});
assert.deepEqual(groupByPlace([t("1",null,e("w1","f",true)),t("2"),t("3",null,e("m","main",false)),t("4",null,e("p",null,false))]).map(p=>[p.label,p.isWorktree,p.roots.length]),[["main",false,1],["f",true,1],[null,false,2]]);
assert.deepEqual([1,2,5,11,18,21].map(n=>plural(n,"агент","агента","агентов")),["1 агент","2 агента","5 агентов","11 агентов","18 агентов","21 агент"]);
const f=t("q",null,{indicator:"unread-success"}); assert.equal(stateOf(f),"fresh"); assert.equal(needsYou(f,true),false); assert.equal(needsYou(f,false),false); assert.equal(isNews(f,[]),true); assert.equal(isNews(f,[t("w",null,{status:"active"})]),false); assert.equal(isNews(f,[t("w")]),true);
const e2=t("q",null,{indicator:"unread-error"}); assert.equal(needsYou(e2,true),false); assert.equal(needsYou(e2,false),true);
assert.equal(ago(0,3*3600e3),"3 ч");
assert.equal(needsYou(t("q",null,{hasPendingInteraction:true}),true),true); assert.equal(needsYou(t("q"),false),false);
});
test("one next step per folder", () => {
  const g = { files: 0, branch: "draft", main: "main", ahead: 0 };
  assert.equal(nextStep(g).action, null);
  assert.equal(nextStep({ ...g, files: 14, ahead: 3 }).action?.label, "Сохранить правки");
  assert.equal(nextStep({ ...g, files: 1 }).text, "1 файл ещё не сохранён");
  assert.equal(nextStep({ ...g, ahead: 3 }).action?.label, "Добавить в основную версию");
  assert.equal(nextStep({ ...g, branch: "main", ahead: 3 }).action, null);
  assert.equal(nextStep({ ...g, main: null, ahead: 3 }).action, null);
  assert.match(explain({ ...g, branch: "main" }, false), /основной версии/);
  assert.match(explain(g, true), /отдельная копия.*черновике «draft»/);
});
