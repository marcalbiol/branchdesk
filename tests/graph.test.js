import test from "node:test";
import assert from "node:assert/strict";
import {layoutGraph} from "../src/graph.js";
test("merge graph tracks both parents",()=>{
  const graph=layoutGraph([
    {hash:"m",parents:"a b"},{hash:"a",parents:"r"},{hash:"b",parents:"r"},{hash:"r",parents:""}
  ]);
  assert.equal(graph[0].edges.length,2);
  assert.equal(graph[1].width,2);
  assert.equal(graph[3].edges.length,0);
});
test("empty history has no graph rows",()=>assert.deepEqual(layoutGraph([]),[]));
