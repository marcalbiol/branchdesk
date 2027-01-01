import assert from "node:assert/strict";
import test from "node:test";
import {endSession, trackScriptSession} from "../src/runSessions.js";

test("stopping one worktree's script preserves the other and its own stopped status", () => {
  const a = {id: "a", path: "worktree-a", script: "dev"};
  const b = {id: "b", path: "worktree-b", script: "dev"};
  let sessions = trackScriptSession(trackScriptSession([], a, 1), b, 2);
  sessions = endSession(sessions, "a", "stopped", null, 3);
  sessions = endSession(sessions, "a", "failed", 1, 4);
  assert.deepEqual(sessions.map(session => session.status), ["stopped", "running"]);
  assert.equal(sessions[0].endedAt, 3);
  assert.equal(sessions[1].path, b.path);
});

test("restarting clears prior exit metadata and evicts old completed scripts only", () => {
  const completed = Array.from({length: 16}, (_, i) => ({id: String(i), script: "dev", status: "success"}));
  const active = {id: "active", script: "dev", status: "running"};
  const next = trackScriptSession([active, ...completed],
    {...completed[0], id: "restart", code: 0, endedAt: 10}, 20);
  assert.equal(next.length, 17);
  assert.equal(next[0], active);
  assert.equal(next[1].id, "1");
  assert.deepEqual(next.at(-1), {
    id: "restart", script: "dev", name: "dev", status: "running", code: null, startedAt: 20, endedAt: null
  });
});
