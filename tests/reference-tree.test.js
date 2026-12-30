import test from "node:test";
import assert from "node:assert/strict";
import {referenceTree} from "../src/referenceTree.js";

test("groups nested references while retaining their full names",()=>{
  const tree=referenceTree(["main","feature/auth","feature/api/login","fix/session","release"]);
  assert.deepEqual(tree.entries,[{name:"main",label:"main"},{name:"release",label:"release"}]);
  assert.deepEqual(tree.directories.map(d=>d.path),["feature","fix"]);
  assert.deepEqual(tree.directories[0].tree.entries,[{name:"feature/auth",label:"auth"}]);
  const nested=tree.directories[0].tree.directories[0];
  assert.equal(nested.path,"feature/api");
  assert.deepEqual(nested.tree.entries,[{name:"feature/api/login",label:"login"}]);
});
test("groups remote names without altering the ref passed to Git",()=>{
  const tree=referenceTree(["origin/main","origin/feature/topic","upstream/master"]);
  assert.deepEqual(tree.directories.map(d=>d.name),["origin","upstream"]);
  assert.equal(tree.directories[0].tree.entries[0].name,"origin/main");
});
