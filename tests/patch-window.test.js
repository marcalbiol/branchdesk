import test from "node:test";
import assert from "node:assert/strict";
import {patchLayout,patchRange,PATCH_LINE_HEIGHT,PATCH_HEADER_HEIGHT} from "../src/patchWindow.js";

test("patch layout preserves line ids and focus order across hunks",()=>{
  const layout=patchLayout([
    {header:"first",lines:[{id:1,change:true},{id:2,change:false},{id:3,change:true}]},
    {header:"second",lines:[{id:5,change:true}]}
  ]);
  assert.deepEqual(layout.focusable,[0,1,3,4,5]);
  assert.deepEqual(layout.rows[0].ids,[1,3]);
  assert.deepEqual(layout.rows[4].ids,[5]);
  assert.equal(layout.rows[2].focusPosition,-1);
  assert.equal(layout.height,2*PATCH_HEADER_HEIGHT+4*PATCH_LINE_HEIGHT);
});

test("window bounds large patches and includes viewport boundaries",()=>{
  const {rows,height}=patchLayout([{lines:Array.from({length:50000},(_,id)=>({id,change:true}))}]);
  const first=patchRange(rows,0,600), last=patchRange(rows,height-600,600);
  assert.equal(first[0],0);
  assert.equal(last[1],rows.length);
  assert.ok(first[1]-first[0]<60);
  assert.ok(last[1]-last[0]<60);
  const middle=patchRange(rows,230000,600,0);
  assert.ok(rows[middle[0]].top<=230000);
  assert.ok(rows[middle[1]-1].top+rows[middle[1]-1].height>230600);
});
