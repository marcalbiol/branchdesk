import test from "node:test";
import assert from "node:assert/strict";
import {patchHunks,demoPatch,demoApply} from "../src/partial.js";

test("selecting a changed line preserves unselected original lines",()=>{
  const patch=demoPatch("one\ntwo","ONE\ntwo");
  const hunks=patchHunks(patch);
  const changed=hunks[0].lines.filter(l=>l.change);
  assert.equal(changed.length,2);
  assert.equal(demoApply(patch,changed.map(l=>l.id)),"ONE\ntwo");
  assert.equal(demoApply(patch,[]),"one\ntwo");
});
