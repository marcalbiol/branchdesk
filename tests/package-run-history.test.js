import assert from "node:assert/strict";
import test from "node:test";
import {scriptRunKey, updateScriptRun} from "../src/packageRunHistory.js";

test("script recents stay distinct across packages and worktrees", () => {
  const root = {packagePath: "package.json", script: "dev", manager: "npm"};
  const nested = {...root, packagePath: "app/package.json"};
  let history = updateScriptRun({}, "A", root);
  history = updateScriptRun(history, "A", nested);
  history = updateScriptRun(history, "B", root);
  history = updateScriptRun(history, "A", {...nested, manager: "pnpm"});
  const restored = JSON.parse(JSON.stringify(history));
  assert.equal(restored.A.selected, scriptRunKey(nested.packagePath, nested.script));
  assert.deepEqual(restored.A.entries.map(run => run.manager), ["pnpm", "npm"]);
  assert.equal(restored.B.entries.length, 1);
});

test("favorite survives recent eviction and removing it clears its selection", () => {
  const favorite = {packagePath: "package.json", script: "favorite", manager: "npm"};
  let history = updateScriptRun({}, "A", favorite, "favorite");
  for (let index = 0; index < 20; index++) {
    history = updateScriptRun(history, "A", {...favorite, script: String(index)});
  }
  assert.equal(history.A.entries.length, 13);
  assert.equal(history.A.entries[0].favorite, true);
  history = updateScriptRun(history, "A", favorite);
  history = updateScriptRun(history, "A", favorite, "remove");
  assert.equal(history.A.selected, "");
  assert.equal(history.A.entries.length, 12);
});
