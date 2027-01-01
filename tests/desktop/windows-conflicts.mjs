import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {dirname,join,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {chromium,expect} from "@playwright/test";
import {fixture} from "./fixture.mjs";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");

await fixture(async ({repo, local}) => {
  const write = (file, contents) => writeFileSync(join(repo, file), contents);
  function commit(message) {
    local("add", "--all");
    local("commit", "-m", message);
  }
  const ours = Buffer.from([0, 9, 255]), theirs = Buffer.from([0, 8, 254]);
  write("binary.dat", Buffer.from([0, 1, 252]));
  write("old.txt", "keep this line\n");
  commit("shared base");
  local("switch", "-c", "incoming");
  local("rm", "old.txt");
  write("a.txt", "incoming a\n");
  write("b.txt", "incoming b\n");
  write("binary.dat", theirs);
  commit("incoming changes");
  local("switch", "main");
  local("mv", "old.txt", "renamed.txt");
  write("a.txt", "our a\n");
  write("b.txt", "our b\n");
  write("binary.dat", ours);
  commit("our changes");
  const originalHead = local("rev-parse", "HEAD");
  assert.throws(() => local("merge", "--no-edit", "incoming"), {status: 1});
  assert.equal(local("status", "--porcelain"), "AA a.txt\nAA b.txt\nUU binary.dat\nUD renamed.txt");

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
    const editor = page.getByRole("dialog", {name:"Resolve merge conflict"});
    async function openConflict(file) {
      await page.locator(".file-row").filter({has:page.getByText(file,{exact:true})})
        .getByTitle("Edit and resolve conflict").click();
      await expect(editor).toContainText(file);
    }
    const choose = name => editor.getByRole("button", {name, exact:true}).click();
    async function apply() {
      await choose("Apply and mark resolved");
      await expect(editor).toBeHidden();
    }

    await openConflict("a.txt");
    await expect(editor.getByText("Both branches added this file")).toBeVisible();
    await choose("Show base");
    await expect(editor.getByText("Common ancestor")).toBeVisible();
    await choose("Accept theirs");
    const external = "externally edited\n";
    execFileSync(process.execPath, ["-e", "require('node:fs').writeFileSync(process.argv[1], process.argv[2])",
      join(repo, "a.txt"), external]);
    await choose("Apply and mark resolved");
    await expect(page.getByRole("status").filter({hasText:"changed externally"})).toBeVisible();
    assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), external);
    assert(local("ls-files", "-u", "--", "a.txt"));
    await choose("Cancel");

    await openConflict("b.txt");
    await choose("Accept theirs");
    await apply();
    assert.equal(local("show", ":b.txt"), "incoming b");
    assert.equal(local("ls-files", "-u", "--", "b.txt"), "");
    await openConflict("binary.dat");
    await expect(editor.getByRole("heading", {name:"Binary conflict"})).toBeVisible();
    await choose("Keep theirs");
    await apply();
    assert.deepEqual(readFileSync(join(repo, "binary.dat")), theirs);
    assert.equal(local("rev-parse", ":binary.dat"), local("rev-parse", "incoming:binary.dat"));
    await openConflict("renamed.txt");
    await expect(editor.getByRole("heading", {name:"Modified or deleted file"})).toBeVisible();
    await choose("Keep yours");
    await apply();
    assert.equal(local("show", ":renamed.txt"), "keep this line");
    assert(!existsSync(join(repo, "old.txt")));

    const abort = page.getByRole("button", {name:"Abort", exact:true});
    await abort.click();
    await page.getByRole("dialog", {name:"Confirm history operation"}).getByRole("button", {name:"Confirm"}).click();
    await expect(abort).toBeHidden();
    assert.equal(local("rev-parse", "HEAD"), originalHead);
    assert.equal(local("status", "--porcelain"), "");
    assert.deepEqual(readFileSync(join(repo, "binary.dat")), ours);
    assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), "our a\n");
    console.log(`Multiple add/add, stale external edit, binary, rename/delete and abort passed in ${await browser.version()}.`);
  } finally {
    if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([new Promise(ok => child.once("exit", ok)), sleep(3000)]);
    }
  }
});
