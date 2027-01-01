import test from "node:test";
import assert from "node:assert/strict";
import {toolbarLevel} from "../src/toolbarWidth.js";
test("narrow windows move secondary Git actions into More",()=>{
  assert.equal(toolbarLevel(520),-1);
  assert.equal(toolbarLevel(539),-1);
  assert.equal(toolbarLevel(540),0);
  assert.equal(toolbarLevel(760),1);
  assert.equal(toolbarLevel(1120),2);
});
