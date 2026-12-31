import { chromium, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");

const root = mkdtempSync(join(tmpdir(), "Branchdesk workspaces "));
const output = resolve(".branchdesk/validation/MAR-21");
const exe = process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/release/branchdesk.exe");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: join(root, "empty"),
  GIT_ALLOW_PROTOCOL: "file",
  GIT_TERMINAL_PROMPT: "0",
  WEBVIEW2_USER_DATA_FOLDER: join(root, "profile"),
});
const git = (path, ...args) => execFileSync("git", ["-C", path, ...args],
  { env, encoding: "utf8", stdio: "pipe", timeout: 60000 }).trim();
const main = join(root, "main", "checkout");
const topic = join(root, "topic", "checkout");
const docs = join(root, "docs");
let child, browser;

async function launch() {
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  let spawnError;
  child = spawn(exe, [], {
    env: { ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port },
    stdio: "ignore",
  });
  child.once("error", error => { spawnError = error; });
  for (let attempt = 0; attempt < 120 && !browser; attempt++) {
    try { browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { timeout: 1000 }); }
    catch {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) throw Error("Desktop exited with code " + child.exitCode);
      await sleep(500);
    }
  }
  if (!browser) throw Error("WebView connection failed");
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(20000);
  await page.getByTitle("Workspace home").waitFor();
  return page;
}

async function stop(graceful = false) {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(ok => child.once("exit", () => ok(true)));
    if (graceful) {
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "(Get-Process -Id " + child.pid + ").CloseMainWindow()"], { stdio: "ignore", timeout: 10000 });
      if (!await Promise.race([exited, sleep(10000, false)])) throw Error("Desktop did not close normally");
    } else {
      child.kill();
      await Promise.race([exited, sleep(3000)]);
    }
  }
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
  child = undefined;
  browser = undefined;
}

const manage = async page => {
  await page.getByRole("button", { name: "Manage workspaces", exact: true }).click();
  return page.getByRole("dialog", { name: "Manage workspaces" });
};
const workspaces = page => page.getByRole("navigation", { name: "Workspaces" });
const selectBranch = (page, branch) => page.locator(".project-tab-select")
  .filter({ hasText: "checkout" }).filter({ has: page.getByText(branch, { exact: true }) }).click();
const expectProject = async (page, branch, content, draft) => {
  await expect(page.getByRole("button", { name: "Browse current branch" })).toHaveText(branch, { timeout: 20000 });
  await expect(page.locator(".diff-scroll")).toContainText(content, { timeout: 20000 });
  if (draft) await expect(page.getByLabel("Commit message")).toHaveValue(draft);
};

try {
  mkdirSync(output, { recursive: true });
  mkdirSync(main, { recursive: true });
  mkdirSync(join(root, "topic"));
  git(main, "init", "-b", "main");
  for (const [key, value] of Object.entries({
    "user.name": "Fixture", "user.email": "fixture@example.invalid",
    "commit.gpgSign": "false", "core.hooksPath": join(root, "no-hooks"),
  })) git(main, "config", "--local", key, value);
  writeFileSync(join(main, "file.txt"), "base\n");
  git(main, "add", "file.txt");
  git(main, "commit", "-m", "fixture");
  git(main, "worktree", "add", "-b", "topic", topic);
  git(root, "clone", "--no-hardlinks", main, docs);
  git(main, "remote", "add", "origin", "https://github.com/acme/checkout.git");
  git(main, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(main, "branch", "--set-upstream-to", "origin/main");
  git(docs, "remote", "set-url", "origin", "https://bitbucket.org/team/docs.git");
  git(docs, "remote", "add", "mirror", "https://code.example.org/community/docs.git");
  writeFileSync(join(main, "file.txt"), "only primary worktree\n");
  writeFileSync(join(topic, "file.txt"), "only topic worktree\n");
  writeFileSync(join(docs, "file.txt"), "only docs repository\n");
  const [mainPath, topicPath, docsPath] = [main, topic, docs].map(path => git(path, "rev-parse", "--show-toplevel"));

  let page = await launch();
  await page.evaluate(({ mainPath, topicPath, docsPath }) => {
    const primary = { path: mainPath, name: "checkout", branch: "main" };
    const linked = { path: topicPath, name: "checkout", branch: "topic" };
    const documentation = { path: docsPath, name: "docs", branch: "main" };
    localStorage.setItem("branchdesk.workspace", JSON.stringify({
      groups: [
        { id: "github.com/acme", label: "github.com/acme", projects: [primary, linked] },
        { id: "bitbucket.org/team", label: "bitbucket.org/team", projects: [documentation] },
      ],
      activeGroup: "github.com/acme", activePath: mainPath,
    }));
    localStorage.setItem("branchdesk.settings", JSON.stringify({ projectNavigation: "tabs", refreshSeconds: 0 }));
  }, { mainPath, topicPath, docsPath });
  await page.reload();
  await expectProject(page, "main", "only primary worktree");
  await workspaces(page).getByRole("button", { name: /bitbucket\.org\/team/ }).click();
  await expectProject(page, "main", "only docs repository");
  await expect(workspaces(page).getByRole("button", { name: /code\.example\.org\/community/ })).toBeVisible();
  await workspaces(page).getByRole("button", { name: /github\.com\/acme/ }).click();
  await expectProject(page, "main", "only primary worktree");
  await page.getByLabel("Commit message").fill("draft primary");

  const dialog = await manage(page);
  const create = async (name, paths, favorite) => {
    await dialog.getByRole("button", { name: "New workspace" }).click();
    await dialog.getByLabel("Workspace name").fill(name);
    await dialog.getByLabel("Color").selectOption("teal");
    for (const path of paths) await dialog.getByRole("checkbox", { name: path, exact: true }).check();
    if (favorite) await dialog.getByRole("checkbox", { name: "Favorite workspace" }).check();
    await dialog.getByRole("button", { name: "Save workspace" }).click();
  };
  await create("Trabajo", [mainPath, topicPath, docsPath], true);
  const primaryStatus = dialog.getByRole("listitem").filter({
    has: page.getByRole("button", { name: "Open " + mainPath, exact: true }),
  });
  await expect(primaryStatus.getByText("origin/main", { exact: true })).toBeVisible();
  await create("Personal", [mainPath, topicPath], false);
  await dialog.getByRole("button", { name: "Done" }).click();
  await workspaces(page).getByRole("button", { name: /Trabajo/ }).click();
  await selectBranch(page, "main");
  await expectProject(page, "main", "only primary worktree", "draft primary");
  await workspaces(page).getByRole("button", { name: /Personal/ }).click();
  await selectBranch(page, "topic");
  await expectProject(page, "topic", "only topic worktree");
  await page.getByLabel("Commit message").fill("draft topic");
  await workspaces(page).getByRole("button", { name: /Trabajo/ }).click();
  await expectProject(page, "main", "only primary worktree", "draft primary");
  await workspaces(page).getByRole("button", { name: /Personal/ }).click();
  await expectProject(page, "topic", "only topic worktree", "draft topic");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("branchdesk.workspace")).activePath))
    .toBe(topicPath);

  await stop(true);
  page = await launch();
  await expectProject(page, "topic", "only topic worktree", "draft topic");
  await workspaces(page).getByRole("button", { name: /Trabajo/ }).click();
  await expectProject(page, "main", "only primary worktree", "draft primary");
  await page.screenshot({ path: join(output, "windows-workspace.png") });
  await manage(page);
  await page.screenshot({ path: join(output, "windows-manage-workspaces.png") });
  console.log("Three Git namespaces, overlapping workspaces and independent linked worktree drafts restored after desktop restart.");
} finally {
  await stop();
  // root is exclusively the directory returned by mkdtemp above.
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
