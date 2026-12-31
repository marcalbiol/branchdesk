import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {snapshot, isValidated} from "../scripts/validation-gate.mjs";

test("validation follows app changes and rejects stale evidence", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "branchdesk-gate-"));
  const git = (...args) => execFileSync("git", args, {cwd:root, stdio:"pipe"});
  const script = fileURLToPath(new URL("../scripts/validation-gate.mjs", import.meta.url));
  const hook = (mode, event) => JSON.parse(execFileSync(process.execPath, [script, mode], {
    cwd:root, input:JSON.stringify(event), encoding:"utf8"
  }));
  const stop = active => hook("stop", {stop_hook_active:active});
  try {
    git("init");
    git("config", "user.name", "Validation Test");
    git("config", "user.email", "validation@example.invalid");
    git("config", "core.hooksPath", path.join(root, "no-hooks"));
    mkdirSync(path.join(root, "src"));
    const file = path.join(root, "src", "app.jsx");
    writeFileSync(file, "initial");
    git("add", "src/app.jsx");
    git("commit", "-m", "initial");
    assert.deepEqual(stop(false), {});
    writeFileSync(file, "changed");
    const state = snapshot(root);
    assert.deepEqual(state.changed, ["src/app.jsx"]);
    assert.equal(stop(false).decision, "block");
    assert.ok(stop(true).systemMessage);
    const readOnlyTurn = {session_id:"test-session", turn_id:"read-only"};
    hook("start", readOnlyTurn);
    writeFileSync(path.join(root, "README.md"), "Documentation only");
    assert.deepEqual(hook("stop", readOnlyTurn), {});
    const report = {status:"reviewed", visualFingerprint:state.visualFingerprint, review:"Inspected the changed view", screenshotsHash:"images"};
    assert.equal(isValidated(state, report, "images"), true);
    assert.equal(isValidated(state, report, "other"), false);
    writeFileSync(file, "changed again");
    assert.equal(hook("stop", readOnlyTurn).decision, "block");
    hook("start", readOnlyTurn);
    assert.ok(hook("stop", {...readOnlyTurn, stop_hook_active:true}).systemMessage);
    assert.equal(isValidated(snapshot(root), report, "images"), false);
    git("add", "src/app.jsx");
    git("commit", "-m", "second");
    const turn = {session_id:"test-session", turn_id:"test-turn"};
    hook("start", turn);
    writeFileSync(file, "committed during turn");
    git("add", "src/app.jsx");
    git("commit", "-m", "third");
    assert.deepEqual(snapshot(root).changed, []);
    assert.equal(hook("stop", turn).decision, "block");
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    rmSync(root, {recursive:true, force:true});
  }
});
