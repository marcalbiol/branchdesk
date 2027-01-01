import test from "node:test";
import assert from "node:assert/strict";
import {normalizeLayout,restoreWorkspacePage} from "../src/workspaceLayout.js";

test("layout migration preserves saved navigation order and appends new tools",()=>{
  const layout=normalizeLayout({navOrder:["history","files","changes","branches","stashes","tools","operationLogs"]});
  assert.equal(layout.navOrder[0],"history");
  assert.equal(layout.navOrder.at(-1),"pullRequests");
  assert.deepEqual(layout.navOrder,["history","files","changes","stashes","tools","operationLogs","pullRequests"]);
});

test("legacy branch pages restore into Git log",()=>{
  assert.equal(restoreWorkspacePage("branches"),"history");
  assert.equal(restoreWorkspacePage("branchHistory"),"history");
  assert.equal(restoreWorkspacePage("files"),"files");
  assert.equal(restoreWorkspacePage(undefined),"changes");
});

test("saved layouts preserve the changes panel visibility with an open default",()=>{
  assert.equal(normalizeLayout({}).changesVisible,true);
  assert.equal(normalizeLayout({changesVisible:false}).changesVisible,false);
});
