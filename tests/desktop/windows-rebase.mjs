import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {dirname,join,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {chromium,expect} from "@playwright/test";
import {fixture} from "./fixture.mjs";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");

await fixture(async ({repo, local, write}) => {
  local("commit", "-am", "one");
  write("two");
  local("commit", "-am", "two");
  const originalHead = local("rev-parse", "HEAD");
  const originalBranch = local("branch", "--show-current");
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  const child = spawn(process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/release/branchdesk.exe"), [], {
    env: {...process.env, WEBVIEW2_USER_DATA_FOLDER:join(dirname(repo), "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port}`},
    stdio: "ignore"
  });
  let browser, launchError;
  child.on("error", error => { launchError = error; });
  try {
    for (let attempt = 0; attempt < 30 && !browser; attempt++) {
      if (launchError) throw launchError;
      if (child.exitCode !== null) throw Error(`Application exited: ${child.exitCode}`);
      try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {timeout: 1000}); }
      catch { await sleep(500); }
    }
    assert(browser, "WebView2 connection failed");
    const page = browser.contexts()[0].pages()[0];
    page.setDefaultTimeout(15000);
    await page.locator(".brand").waitFor();
    await page.evaluate(path => localStorage.setItem("branchdesk.workspace", JSON.stringify({
      groups:[{id:"local", label:"Local repositories", projects:[{path, name:"sample", context:{}}]}],
      activeGroup:"local", activePath:path
    })), repo);
    await page.reload();
    await expect(page.locator(".project-switcher .project-select-trigger")).toHaveText("sample");

    const navigation = page.getByRole("navigation", {name:"Workspace navigation"});
    const confirm = page.getByRole("dialog", {name:"Confirm history operation"});
    const operation = name => page.getByRole("button", {name, exact:true});
    async function runOperation(name) {
      await operation(name).click();
      await confirm.getByRole("button", {name:"Confirm"}).click();
    }
    async function interruptRebase() {
      await navigation.getByRole("button", {name:"Git log"}).click();
      await operation("Interactive rebase").click();
      const dialog = page.getByRole("dialog", {name:"Interactive rebase"});
      await dialog.getByLabel("Rebase base").fill("HEAD~2");
      await dialog.getByRole("button", {name:"Preview"}).click();
      const recovery = dialog.getByText(/^refs\/branchdesk\//);
      await expect(recovery).toBeVisible();
      const ref = await recovery.textContent();
      await dialog.getByRole("button", {name:"Move up"}).last().click();
      await dialog.getByRole("button", {name:"Confirm rebase"}).click();
      await expect(dialog.getByRole("alert")).toContainText("Recovery ref:");
      assert.equal(local("rev-parse", ref), originalHead);
      assert.equal(local("status", "--porcelain"), "UU fixture.txt");
      await dialog.getByRole("button", {name:"Cancel"}).click();
      return ref;
    }
    async function resolveConflict(content) {
      await navigation.getByRole("button", {name:"Local changes"}).click();
      await page.getByTitle("Edit and resolve conflict").click();
      const dialog = page.getByRole("dialog", {name:"Resolve merge conflict"});
      await dialog.getByRole("button", {name:"Accept theirs"}).click();
      await dialog.getByRole("button", {name:"Apply and mark resolved"}).click();
      await expect(dialog).toBeHidden();
      assert.equal(local("show", ":fixture.txt"), content);
      assert.equal(local("ls-files", "-u"), "");
    }

    await interruptRebase();
    await runOperation("Abort");
    await expect(operation("Abort")).toBeHidden();
    assert.equal(local("rev-parse", "HEAD"), originalHead);
    assert.equal(local("branch", "--show-current"), originalBranch);
    assert.equal(local("status", "--porcelain"), "");

    const recovery = await interruptRebase();
    await resolveConflict("two");
    await runOperation("Continue");
    await expect.poll(() => local("status", "--porcelain")).toBe("UU fixture.txt");
    await resolveConflict("edited");
    await runOperation("Continue");
    await expect(operation("Abort")).toBeHidden();
    assert.equal(local("branch", "--show-current"), originalBranch);
    assert.equal(local("status", "--porcelain"), "");
    assert.equal(local("log", "-2", "--format=%s"), "one\ntwo");
    assert.equal(local("show", "HEAD:fixture.txt"), "edited");
    assert.equal(local("rev-parse", recovery), originalHead);
    console.log(`Interactive rebase interruption, abort and continuation passed in ${await browser.version()}.`);
  } finally {
    if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([new Promise(ok => child.once("exit", ok)), sleep(3000)]);
    }
  }
});
