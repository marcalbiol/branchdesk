import assert from "node:assert/strict";
import test from "node:test";
import {bookmarkKey,editBookmark} from "../src/fileBookmarks.js";

test("bookmarks keep worktrees, branches, lines, and revisions separate",()=>{
  const file={kind:"file",path:"src/main.js",line:4,branch:"main",content:"discard"};
  const otherBranch={...file,branch:"topic"};
  const otherLine={...file,line:12};
  const revision={kind:"revision",path:file.path,revision:"a".repeat(40)};
  let state=[file,otherBranch,otherLine,revision].reduce((all,location)=>editBookmark(all,"A",location,"toggle"),{});
  state=editBookmark(state,"B",file,"toggle");
  state=editBookmark(state,"A",otherLine,"rename","  Verify output  ");
  const restored=JSON.parse(JSON.stringify(state));
  assert.equal(new Set(restored.A.map(bookmarkKey)).size,4);
  assert.equal(restored.A.find(item=>item.line===12).label,"Verify output");
  assert.equal(restored.B[0].content,undefined);
  assert.equal(editBookmark(restored,"A",otherLine,"toggle").A.length,3);
  assert.equal(editBookmark(restored,"B",file,"remove").B,undefined);
});

test("bookmark retention is bounded by worktree and entry count",()=>{
  let state={};
  for(let i=0;i<50;i++)state=editBookmark(state,"A",{kind:"file",path:`file-${i}`},"toggle");
  assert.equal(state.A.length,40);
  assert.equal(state.A[0].path,"file-49");
  for(let i=0;i<50;i++)state=editBookmark(state,`tree-${i}`,{kind:"file",path:"file"},"toggle");
  assert.equal(Object.keys(state).length,40);
});
