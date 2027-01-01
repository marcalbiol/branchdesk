import assert from "node:assert/strict";
import test from "node:test";
import {visitLocation,moveLocation,worktreeLocations} from "../src/recentLocations.js";

test("recent locations isolate worktrees and distinguish a file, diff and historical revision", () => {
  const file={kind:"file",path:"src/main.js",line:4,column:2,top:60,content:"discard"};
  const diff={kind:"diff",path:file.path,scope:"work",branch:"main"};
  const revision={kind:"revision",path:file.path,revision:"a".repeat(40)};
  let state=visitLocation({}, "A",file);
  state=visitLocation(state,"A",diff);
  state=visitLocation(state,"A",revision);
  state=visitLocation(state,"B",{...file,line:10});
  const restored=JSON.parse(JSON.stringify(state));
  assert.deepEqual(restored.A.recent.map(entry=>entry.kind),["revision","diff","file"]);
  assert.equal(restored.A.recent[2].line,4);
  assert.equal(restored.A.recent[2].content,undefined);
  assert.equal(restored.B.recent[0].line,10);
});

test("back and forward preserve the stack until a new location branches from it", () => {
  const file={kind:"file",path:"a.js"};
  const state=["a.js","b.js","c.js"].reduce((all,path)=>visitLocation(all,"A",{...file,path}),{});
  const back=moveLocation(state,"A",-1);
  assert.equal(back.location.path,"b.js");
  const scrolled=visitLocation(back.state,"A",{...back.location,line:15});
  assert.equal(moveLocation(scrolled,"A",1).location.path,"c.js");
  const branched=visitLocation(scrolled,"A",{...file,path:"d.js"});
  assert.equal(moveLocation(branched,"A",1).location,null);
  assert.equal(moveLocation(branched,"A",-1).location.line,15);
});

test("location histories are bounded", () => {
  let state={};
  for(let i=0;i<50;i++)state=visitLocation(state,"A",{kind:"file",path:`file-${i}`});
  assert.equal(worktreeLocations(state,"A").recent.length,30);
  assert.equal(worktreeLocations(state,"A").stack.length,30);
  for(let i=0;i<50;i++)state=visitLocation(state,`tree-${i}`,{kind:"file",path:"file"});
  assert.equal(Object.keys(state).length,40);
  assert.equal(worktreeLocations(state,"A").index,-1);
});
