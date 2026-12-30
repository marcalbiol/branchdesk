import test from "node:test";
import assert from "node:assert/strict";
import {fileTreeStatus} from "../src/fileTreeStatus.js";

test("summarizes Git changes and drafts through nested directories",()=>{
  const statuses=fileTreeStatus([
    {path:"src/a.ts",index:" ",work:"M"},
    {path:"src/new.ts",index:"?",work:"?"},
    {path:"src/conflict.ts",index:"U",work:"U",conflict:true},
    {path:"old.txt",index:"D",work:" "}
  ],["src/a.ts","docs/notes.md"]);
  assert.equal(statuses.get("src"),"conflict");
  assert.equal(statuses.get("src/a.ts"),"draft");
  assert.equal(statuses.get("src/new.ts"),"added");
  assert.equal(statuses.get("old.txt"),"deleted");
  assert.equal(statuses.get("docs"),"draft");
});
