import test from "node:test";
import assert from "node:assert/strict";
import {diffRows, conflictParts} from "../src/diff.js";
test("split diff preserves line numbers and changed lines",()=>{
  const rows=diffRows("a\nb\nc","a\nB\nc");
  assert.equal(rows[0].kind,"same");
  assert.deepEqual(rows[1],{left:"b",ln:2,right:"B",rn:2,kind:"change"});
  assert.equal(rows[2].rn,3);
});
test("conflict parser supports diff3 markers",()=>{
  const parts=conflictParts("before\n<<<<<<< HEAD\nyours\n||||||| base\nbase\n=======\ntheirs\n>>>>>>> other\nafter\n");
  assert.deepEqual(parts,[{type:"text",text:"before\n"},{type:"conflict",ours:"yours\n",theirs:"theirs\n"},{type:"text",text:"after\n"}]);
});
test("plain text is preserved",()=>assert.deepEqual(conflictParts("hello\n"),[{type:"text",text:"hello\n"}]));

test("large unchanged regions retain line numbers around a small edit",()=>{
  const lines=Array.from({length:2000},(_,i)=>"line "+i);
  const changed=[...lines];changed[1000]="edited";
  const rows=diffRows(lines.join("\n"),changed.join("\n"));
  assert.equal(rows.length,2000);
  assert.deepEqual(rows[1000],{left:"line 1000",ln:1001,right:"edited",rn:1001,kind:"change"});
  assert.equal(rows[1999].rn,2000);
  assert.ok(diffRows(lines.join("\n"),lines.join("\n")).every(r=>r.kind==="same"));
});
test("insertions and deletions keep independent suffix numbers",()=>{
  const rows=diffRows("a\nb\nc","a\nx\nb\nc");
  assert.deepEqual(rows.at(-1),{left:"c",right:"c",ln:3,rn:4,kind:"same"});
});
