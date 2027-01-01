import test from "node:test";
import assert from "node:assert/strict";
import {shelfFiles,shelfHunks,shelfPreview} from "../src/shelfSelection.js";

test("shelf selection previews only selected hunks and files",()=>{
  const patch="diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-a\n+b\n@@ -9 +9 @@\n-x\n+y\n";
  const files=[{path:"a",patch},{path:"b",patch:"other"}];
  assert.equal(shelfHunks(patch).length,2);
  assert.deepEqual(shelfFiles(files,{a:[1]},true),[{path:"a",hunks:[1],expected:patch}]);
  assert.match(shelfPreview(files,{a:[1]}),/@@ -9/);
  assert.doesNotMatch(shelfPreview(files,{a:[1]}),/@@ -1/);
  assert.equal(shelfPreview(files,{a:null}),patch);
});
