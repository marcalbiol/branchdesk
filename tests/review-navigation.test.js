import test from "node:test";
import assert from "node:assert/strict";
import {changeStarts} from "../src/reviewNavigation.js";

test("change navigation groups adjacent rows and respects folded context",()=>{
  assert.deepEqual(changeStarts([{kind:"same"},{kind:"change"},{kind:"change"},
    {kind:"fold"},{kind:"remove"},{kind:"add"},{kind:"same"},{kind:"change"}]),[1,4,7]);
  assert.deepEqual(changeStarts([{kind:"same"},{left:"old"},{right:"new"},{kind:"same"}]),[1]);
  assert.deepEqual(changeStarts([]),[]);
});
