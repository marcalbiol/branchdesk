import {chromium, expect} from "@playwright/test";
import {execFileSync, spawn} from "node:child_process";
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {createServer} from "node:net";
import {setTimeout as sleep} from "node:timers/promises";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root = mkdtempSync(join(tmpdir(), "Branchdesk console "));
const repo = join(root, "repo");
const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env, {GIT_CONFIG_NOSYSTEM:"1", GIT_CONFIG_GLOBAL:join(root,"empty"), GIT_TERMINAL_PROMPT:"0"});
const git = (...args)=>execFileSync("git", ["-C",repo,...args], {env, stdio:"pipe", encoding:"utf8"}).trim();
let child, browser;
try {
  mkdirSync(repo);
  git("init", "-b", "main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", join(root,"no-hooks"));
  writeFileSync(join(repo,"file.txt"), "base\n");
  git("add", "file.txt"); git("commit", "-m", "base");
  writeFileSync(join(repo,"file.txt"), "changed\n");
  const server = createServer();
  await new Promise((ok, fail)=>server.once("error",fail).listen(0,"127.0.0.1",ok));
  const port = server.address().port;
  await new Promise(ok=>server.close(ok));
  child = spawn(process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/debug/branchdesk.exe"), [], {
    env:{...env, WEBVIEW2_USER_DATA_FOLDER:join(root,"profile"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port}, stdio:"ignore"
  });
  for (let i=0; i<120 && !browser; i++) {
    try { browser = await chromium.connectOverCDP("http://127.0.0.1:"+port, {timeout:1000}); }
    catch { if (child.exitCode !== null) throw Error("Application exited: "+child.exitCode); await sleep(500); }
  }
  if (!browser) throw Error("WebView2 connection failed");
  const page = browser.contexts()[0].pages()[0];
  await page.locator(".brand").waitFor();
  await page.evaluate(path=>localStorage.setItem("branchdesk.workspace", JSON.stringify({
    groups:[{id:"local",label:"Local repositories",projects:[{path,name:"repo",context:{}}]}], activeGroup:"local", activePath:path
  })), repo);
  await page.reload();
  await page.locator(".file-row").filter({hasText:"file.txt"}).getByTitle("Stage file").click();
  await expect.poll(()=>git("diff","--cached","--name-only")).toBe("file.txt");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await page.getByRole("button",{name:"Console",exact:true}).click();
  const output = page.getByLabel("Git console output");
  await expect(output).toHaveValue(/git .*add[\s\S]*OK/);
  await page.evaluate(async path=>{
    try { await window.__TAURI_INTERNALS__.invoke("git_request", {path,action:"push",arg:"",value:""}); }
    catch { /* No remote is configured in the disposable repository. */ }
  }, repo);
  await expect(output).toHaveValue(/git push[\s\S]*Failed/);
  await page.getByRole("button",{name:"Clear console"}).click();
  await expect(output).toHaveValue("");
  console.log("Native WebView Git console: stage, failed push and clear passed.");
} finally {
  if (browser) await Promise.race([browser.close().catch(()=>{}), sleep(1500)]);
  if (child && child.exitCode === null) { child.kill(); await Promise.race([new Promise(ok=>child.once("exit",ok)), sleep(3000)]); }
  try { rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300}); } catch (error) { console.warn("Temporary profile cleanup:", error.message); }
}
