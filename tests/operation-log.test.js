import test from "node:test";
import assert from "node:assert/strict";
import {addLog, clearLogs, getLogs, formatLogs, redactLog} from "../src/operationLog.js";

test("redacts credentials and tokens from Git errors", () => {
  const text = redactLog("fatal: https://user:pass@example.com/repo?token=abc Authorization: Bearer abc123 password=secret ghp_123456");
  for (const secret of ["user", "pass@example", "abc123", "secret", "ghp_123456", "token=abc"]) assert.ok(!text.includes(secret));
  assert.match(text, /redacted/);
});

test("logs are copyable, bounded, deduplicated and clearable", () => {
  clearLogs();
  addLog("error", "clone", "repository not found");
  addLog("error", "clone", "repository not found");
  assert.equal(getLogs().length, 1);
  assert.equal(getLogs()[0].count, 2);
  assert.match(formatLogs(getLogs()), /ERROR clone.*×2[\s\S]*repository not found/);
  for (let i=0;i<220;i++) addLog("error", "status", String(i));
  assert.equal(getLogs().length, 200);
  clearLogs();
  assert.equal(formatLogs(getLogs()), "");
});
