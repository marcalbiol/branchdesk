import test from "node:test";
import assert from "node:assert/strict";
import {diffRows,previewDiffRows,MAX_PREVIEW_LINES} from "../src/diff.js";
import {demoApply,demoPatch,patchHunks} from "../src/partial.js";

for(const n of [10000,50000])test("distant edits at "+n,()=>{
  const lines=Array.from({length:n},(_,i)=>"line "+i);
  const before=lines.join("\n");
  lines[10]="first";
  const expected=lines.join("\n");
  lines[n-10]="last";
  const after=lines.join("\n");
  const rows=diffRows(before,after);
  assert.equal(rows.length,n);
  assert.deepEqual(rows.filter(r=>r.kind!=="same").map(r=>[r.ln,r.rn]),[[11,11],[n-9,n-9]]);
  const patch=demoPatch(before,after);
  const changes=patchHunks(patch)[0].lines.filter(l=>l.change);
  assert.equal(changes.length,4);
  assert.equal(demoApply(patch,changes.slice(0,2).map(l=>l.id)),expected);
});
test("shifted repeated CRLF context",()=>{
  const context="repeat\r\n".repeat(2000);
  const rows=diffRows(context+"old","insert\r\n"+context+"new");
  assert.equal(rows.filter(r=>r.kind==="same").length,2000);
  assert.deepEqual(rows[1],{left:"repeat\r",right:"repeat\r",ln:1,rn:2,kind:"same"});
});

test("dense changes omit the uncertain region and reject synthetic staging",()=>{
  const text=side=>["start",...Array.from({length:1000},(_,i)=>i%3===1?"shared":side+i),"end"].join("\n");
  const before=text("a"),after=text("b");
  const rows=diffRows(before,after);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[1],{kind:"omitted",oldCount:1000,newCount:1000});
  assert.equal(rows[2].rn,1002);
  assert.throws(()=>demoPatch(before,after),/incomplete/i);
});

test("large pure additions are exact",()=>{
  const rows=diffRows("", "new\n".repeat(999)+"last");
  assert.equal(rows.length,1000);
  assert.equal(rows.at(-1).rn,1000);
  assert.ok(rows.every(r=>r.right!==undefined&&r.left===undefined));
});
test("preview rejects excessive short lines before constructing a diff",()=>{
  const atLimit="x\n".repeat(MAX_PREVIEW_LINES-1)+"x";
  assert.equal(previewDiffRows(atLimit,atLimit).length,MAX_PREVIEW_LINES);
  assert.deepEqual(previewDiffRows(atLimit,atLimit+"\n"),[{kind:"omitted",reason:"line_limit"}]);
  assert.deepEqual(previewDiffRows("x\r\ny","x\r\nY"),diffRows("x\r\ny","x\r\nY"));
});
