import test from "node:test";
import assert from "node:assert/strict";
import {foldDiffRows} from "../src/diffFold.js";

const same = n => Array.from({length:n},(_,i)=>({kind:"same",ln:i+1,rn:i+1}));

test("folds only distant context and preserves change and line numbers",()=>{
  const rows=same(25);
  rows[8]={kind:"change",ln:9,rn:9};
  rows[17]={kind:"change",ln:18,rn:18};
  const folded=foldDiffRows(rows);
  assert.deepEqual(folded.filter(r=>r.kind==="fold").map(r=>[r.foldKey,r.count]),[[0,5],[9,2],[18,4]]);
  assert.deepEqual(folded.filter(r=>r.kind==="change"),[rows[8],rows[17]]);
  assert.deepEqual(foldDiffRows(rows,new Set([0,9,18])),rows);
  assert.equal(foldDiffRows(rows,new Set([9])).filter(r=>r.kind==="fold").length,2);
});

test("does not fold identical files, short context or omitted rows",()=>{
  const identical=same(20);
  assert.equal(foldDiffRows(identical),identical);
  const short=[...same(2),{kind:"change"},...same(2),{kind:"omitted"}];
  assert.deepEqual(foldDiffRows(short),short);
});
