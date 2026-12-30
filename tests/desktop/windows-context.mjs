import { chromium, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root = mkdtempSync(join(tmpdir(), "Branchdesk context "));
const A = join(root, "A"), B = join(root, "B"), remote = join(root, "remote.git");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "empty"),
  GIT_ALLOW_PROTOCOL: "file", GIT_TERMINAL_PROMPT: "0" });
const git = (path, ...args) => execFileSync("git", ["-C", path, ...args],
  { env, encoding: "utf8", stdio: "pipe", timeout: 60000 }).trim();
const slash = path => path.replaceAll("\\", "/");
const marker = join(root, "started"), done = join(root, "done"), script = join(root, "slow.sh");
let child, browser;
try {
  mkdirSync(A); git(A, "init", "-b", "main");
  for (const [key, value] of Object.entries({ "user.name": "Fixture", "user.email": "fixture@example.invalid",
    "commit.gpgSign": "false", "core.hooksPath": join(root, "no-hooks") }))
    git(A, "config", "--local", key, value);
  writeFileSync(join(A, "file.txt"), "base\n");
  writeFileSync(join(A, "other.txt"), "base\n");
  git(A, "add", "."); git(A, "commit", "-m", "base");
  git(root, "clone", "--bare", A, remote);
  git(A, "remote", "add", "origin", remote);
  writeFileSync(script, "printf started > '" + slash(marker) + "'\nsleep 5\nprintf done > '" +
    slash(done) + "'\nexec git-upload-pack \"$@\"\n");
  git(A, "config", "remote.origin.uploadpack", "sh '" + slash(script) + "'");
  git(A, "worktree", "add", "-b", "topic", B);
  writeFileSync(join(A, "file.txt"), "only A\n");
  writeFileSync(join(B, "file.txt"), "only B\n");
  writeFileSync(join(B, "other.txt"), "stage B\n");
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
    localStorage.setItem("branchdesk.settings", JSON.stringify({ projectNavigation: "tabs", refreshSeconds: 0 }));
  }, { A, B });
  await page.reload();
  await expect(page.locator(".diff-scroll")).toContainText("only A", { timeout: 20000 });
  const cancelled = await page.evaluate(async path => {
    const requestId = "native-cancel-test";
    await window.__TAURI_INTERNALS__.invoke("cancel_git_reads", { requestIds: [requestId] });
    try { await window.__TAURI_INTERNALS__.invoke("git_request", { path, action: "status", requestId }); return false; }
    catch (error) { return String(error).includes("Git read cancelled"); }
  }, A);
  if (!cancelled) throw Error("Native cancellation did not propagate");
  await page.getByLabel("Commit message").fill("draft A");
  await page.getByRole("navigation", { name: "Git actions" }).getByRole("button", { name: "Fetch", exact: true }).click();
  await expect.poll(() => existsSync(marker), { timeout: 15000 }).toBe(true);
  // A mutation in the linked worktree must wait for the shared-repository fetch.
  await page.evaluate(path => {
    window.stageFinished = false;
    window.stageTask = window.__TAURI_INTERNALS__.invoke("git_request", {
      path, action: "stage", arg: "other.txt"
    }).then(() => { window.stageFinished = true; });
  }, B);
  await sleep(300);
  if (await page.evaluate(() => window.stageFinished)) throw Error("Mutation bypassed the fetch lock");
  await page.keyboard.press("Alt+2");
  await expect(page.locator(".diff-scroll")).toContainText("only B");
  await page.getByLabel("Commit message").fill("draft B");
  await expect.poll(() => existsSync(done), { timeout: 15000 }).toBe(true);
  await page.evaluate(() => window.stageTask);
  if (git(B, "diff", "--cached", "--name-only") !== "other.txt" ||
      git(A, "diff", "--cached", "--name-only") !== "") throw Error("Worktree index isolation failed");
  await sleep(1000);
  await expect(page.locator(".diff-scroll")).toContainText("only B");
  await page.keyboard.press("Alt+1");
  await expect(page.getByLabel("Commit message")).toHaveValue("draft A");
  await expect(page.locator(".diff-scroll")).toContainText("only A");
  console.log("Native cancellation and slow local fetch with linked worktree switching passed.");
} finally {
  if (child && child.exitCode === null) { child.kill(); await sleep(1500); }
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
