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
