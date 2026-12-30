import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

test("development startup uses the installed Vite entry point", () => {
  const config = JSON.parse(readFileSync(path.join(root, "src-tauri/tauri.conf.json"), "utf8"));
  assert.match(config.build.beforeDevCommand, /^node node_modules\/vite\/bin\/vite\.js\b/);
});

test("Windows launcher can check readiness without pnpm on PATH", {
  skip: process.platform !== "win32",
}, () => {
  const powershell = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const result = spawnSync(powershell, [
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "launch-branchdesk.ps1"), "-Check",
  ], {
    encoding: "utf8",
    env: { ...process.env, PATH: path.dirname(process.execPath) },
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.match(result.stdout, /launcher is ready/);
});
