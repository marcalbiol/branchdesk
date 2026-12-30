import test from "node:test";
import assert from "node:assert/strict";
import {normalizeLayout} from "../src/workspaceLayout.js";

test("layout migration preserves saved navigation order and appends new tools",()=>{
  const layout=normalizeLayout({navOrder:["history","files","changes","branches","stashes","tools","operationLogs"]});
  assert.equal(layout.navOrder[0],"history");
  assert.equal(layout.navOrder.at(-1),"pullRequests");
  assert.equal(layout.navOrder.length,8);
});
