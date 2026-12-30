import test from "node:test";
import assert from "node:assert/strict";
import {recentBranches} from "../src/recentBranches.js";

test("recent branches follow checkout order, remove deleted refs and respect the limit",()=>{
  assert.deepEqual(recentBranches(["main","old","topic","main"],"topic",["main","topic"],2),["topic","main"]);
  assert.deepEqual(recentBranches(["main","topic"],"next",["main","topic","next"],2),["next","main"]);
  assert.deepEqual(recentBranches(["main"],"",["main"]),["main"]);
  assert.deepEqual(recentBranches(null,"main",["main"]),["main"]);
});
