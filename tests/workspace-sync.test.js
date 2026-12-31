import test from "node:test";
import assert from "node:assert/strict";
import {runWorkspaceSync} from "../src/workspaceSync.js";

test("workspace sync limits concurrency and isolates failures and skips", async () => {
  let active=0, peak=0;
  const updates=[];
  const result=await runWorkspaceSync(["a","b","c","d","a"],"pull",async path=>{
    active++; peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,5));
    active--;
    if(path==="b") throw Error("offline");
    if(path==="c") return {state:"skipped",reason:"Working tree is dirty"};
    return {state:"completed"};
  },entry=>updates.push(entry),2);
  assert.equal(peak,2);
  assert.equal(result.length,4);
  assert.equal(result.find(x=>x.path==="b").state,"failed");
  assert.equal(result.find(x=>x.path==="c").state,"skipped");
  assert.equal(updates.filter(x=>x.state==="completed").length,2);
  assert.equal(updates.filter(x=>x.state==="running").length,4);
});
