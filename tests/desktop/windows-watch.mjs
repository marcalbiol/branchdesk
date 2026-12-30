import { chromium, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root = mkdtempSync(join(tmpdir(), "Branchdesk watch "));
const A = join(root, "A"), B = join(root, "B");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "empty"),
  GIT_ALLOW_PROTOCOL: "file", GIT_TERMINAL_PROMPT: "0" });
const git = (path, ...args) => execFileSync("git", ["-C", path, ...args],
  { env, encoding: "utf8", stdio: "pipe", timeout: 60000 }).trim();
let child, browser;
try {
  mkdirSync(A); git(A, "init", "-b", "main");
  for (const [key, value] of Object.entries({ "user.name": "Fixture", "user.email": "fixture@example.invalid",
    "commit.gpgSign": "false", "core.hooksPath": join(root, "no-hooks") }))
    git(A, "config", "--local", key, value);
  const file = path => join(path, "file.txt");
  writeFileSync(file(A), "base\n");
  git(A, "add", "."); git(A, "commit", "-m", "base");
  git(A, "worktree", "add", "-b", "topic", B);
  writeFileSync(file(A), "first A\n"); writeFileSync(file(B), "first B\n");
  const server = createServer();
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  child = spawn(process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/release/branchdesk.exe"), [], {
    env: { ...env, WEBVIEW2_USER_DATA_FOLDER: join(root, "profile"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port }, stdio: "ignore"
  });
  for (let i = 0; i < 120 && !browser; i++) {
    try { browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { timeout: 1000 }); }
    catch { if (child.exitCode !== null) throw Error("Desktop exited"); await sleep(500); }
  }
  if (!browser) throw Error("WebView connection failed");
  const page = browser.contexts()[0].pages()[0];
  await page.locator("body").waitFor();
  await page.evaluate(({ A, B }) => {
    const projects = [{ path: A, name: "A", branch: "main" }, { path: B, name: "B", branch: "topic" }];
    localStorage.setItem("branchdesk.workspace", JSON.stringify({
      groups: [{ id: "local", label: "Local", projects }], activeGroup: "local", activePath: A
    }));
    localStorage.setItem("branchdesk.settings", JSON.stringify({ projectNavigation: "tabs", refreshSeconds: 300 }));
  }, { A, B });
  await page.reload();
  const diff = page.locator(".diff-scroll");
  await expect(diff).toContainText("first A", { timeout: 20000 });
  // The fallback scan is five minutes away.
  await sleep(1500);
  writeFileSync(file(A), "second A\n");
  await expect(diff).toContainText("second A", { timeout: 15000 });
  git(A, "add", "file.txt");
  await page.getByRole("button", { name: /^Staged/ }).click();
  await expect(diff).toContainText("second A", { timeout: 15000 });
  git(A, "commit", "-m", "external commit");
  await expect(page.locator(".file-row")).toHaveCount(0, { timeout: 15000 });
  await page.getByRole("button", { name: /^Unstaged/ }).click();
  const untracked = join(A, "untracked.txt");
  writeFileSync(untracked, "new file\n");
  await expect(page.locator(".file-row").filter({ hasText: "untracked.txt" })).toHaveCount(1, { timeout: 15000 });
  unlinkSync(untracked);
  await expect(page.locator(".file-row")).toHaveCount(0, { timeout: 15000 });
  git(A, "branch", "external");
  const branch = page.locator(".branch-item").filter({ hasText: "external" });
  await expect(branch).toHaveCount(1, { timeout: 15000 });
  git(A, "pack-refs", "--all");
  git(A, "branch", "-D", "external");
  await expect(branch).toHaveCount(0, { timeout: 15000 });
  await page.keyboard.press("Alt+2");
  await expect(diff).toContainText("first B", { timeout: 15000 });
  await sleep(1000);
  writeFileSync(file(B), "second B\n");
  await expect(diff).toContainText("second B", { timeout: 15000 });
  console.log("Native file, index and ref notifications passed in linked worktrees.");
} finally {
  if (child && child.exitCode === null) { child.kill(); await sleep(1500); }
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
