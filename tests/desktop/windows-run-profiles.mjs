import {chromium,expect} from "@playwright/test";
import {execFileSync,spawn} from "node:child_process";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";

if(process.platform!=="win32")throw Error("Windows WebView2 is required");
const root=mkdtempSync(join(tmpdir(),"Branchdesk run profiles "));
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_TERMINAL_PROMPT:"0",
  WEBVIEW2_USER_DATA_FOLDER:join(root,"webview")});
const paths=["A","B"].map(name=>join(root,"work tree "+name));
let child,browser,page,reference="test-"+Date.now(),secretSaved=false;
try {
  for(const path of paths){
    mkdirSync(path);
    execFileSync("git",["init","-b","main",path],{env,stdio:"pipe"});
  }
  writeFileSync(join(paths[0],"package.json"),JSON.stringify({scripts:{fixture:"node -e \"console.log('package'+'-ok')\"",
    interactive:"node -e \"console.log('input-'+'ready');process.stdin.once('data',d=>{console.log('received:'+d.toString().trim());process.exit(0)})\""}},null,2));
  const server=createServer();
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const port=server.address().port;await new Promise(ok=>server.close(ok));
  child=spawn(process.env.BRANCHDESK_RELEASE_EXE||resolve("src-tauri/target/debug/branchdesk.exe"),[],{
    env:{...env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  for(let i=0;i<120&&!browser;i++){
    try{browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch{if(child.exitCode!==null)throw Error("Desktop exited");await sleep(500);}
  }
  assert(browser,"WebView connection failed");
  page=browser.contexts()[0].pages()[0];page.setDefaultTimeout(20000);
  await page.getByTitle("Workspace home").waitFor();
  await page.evaluate(paths=>{
    const projects=paths.map((path,i)=>({path,name:"Work "+i,branch:"main"}));
    localStorage.setItem("branchdesk.workspace",JSON.stringify({
      groups:[{id:"local",label:"Local repositories",projects}],activeGroup:"local",activePath:paths[0]}));
    localStorage.setItem("branchdesk.settings",JSON.stringify({restoreWorkspace:true,refreshSeconds:0}));
  },paths.map(p=>p.replaceAll("\\","/")));
  await page.reload();
  const invoke=(cmd,args)=>page.evaluate(({cmd,args})=>window.__TAURI_INTERNALS__.invoke(cmd,args),{cmd,args});
  await expect(page.getByLabel("Package script",{exact:true})).toHaveValue("fixture");
  await page.getByRole("button",{name:"Run fixture"}).click();
  await expect(page.getByLabel("Integrated terminal")).toBeVisible();
  await expect(page.locator(".xterm-rows").last()).toContainText("package-ok",{timeout:20000});
  await expect(page.getByRole("button",{name:"Run fixture"})).toBeVisible();
  await page.getByTitle("Hide terminal").click();
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await page.getByRole("treeitem",{name:"package.json"}).click();
  await expect(page.locator(".run-script-glyph")).toHaveCount(2,{timeout:20000});
  await page.locator(".run-script-glyph").first().click();
  await expect(page.locator(".xterm-rows").last()).toContainText("package-ok",{timeout:20000});
  await expect(page.getByRole("button",{name:"Run fixture"})).toBeVisible();
  await page.getByLabel("Package script",{exact:true}).selectOption("interactive");
  await page.getByRole("button",{name:"Run interactive"}).click();
  await expect(page.locator(".xterm-rows").last()).toContainText("input-ready",{timeout:20000});
  if(process.env.BRANCHDESK_SCRIPT_SCREENSHOT)await page.screenshot({path:process.env.BRANCHDESK_SCRIPT_SCREENSHOT});
  await page.locator(".xterm-helper-textarea").last().focus();
  await page.keyboard.type("hello");await page.keyboard.press("Enter");
  await expect(page.locator(".xterm-rows").last()).toContainText("received:hello",{timeout:20000});
  await page.getByRole("button",{name:"Run interactive"}).click();
  await expect(page.locator(".xterm-rows").last()).toContainText("input-ready",{timeout:20000});
  await page.getByRole("button",{name:"Stop interactive"}).click();
  await expect(page.getByRole("button",{name:"Run interactive"})).toBeVisible();
  await page.getByTitle("Hide terminal").click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Run configurations"}).click();
  await page.getByRole("button",{name:"New configuration"}).click();
  await page.getByLabel("Name",{exact:true}).fill("Fixture");
  await page.getByLabel("Executable",{exact:true}).fill(process.execPath);
  await page.getByLabel("Arguments (JSON array)").fill(JSON.stringify(["-e",
    "console.log('cwd='+process.cwd()); console.log('mode='+process.env.MODE); setInterval(()=>{},1000)"]));
  await page.getByLabel("Environment (non-sensitive JSON object)").fill('{"MODE":"fixture"}');
  await page.getByRole("button",{name:"Save configuration"}).click();
  await page.getByRole("button",{name:"Start Fixture"}).click();
  await expect(page.locator(".run-output pre").last()).toContainText("mode=fixture");
  await expect(page.locator(".run-output pre").last()).toContainText("work tree A");
  const fixtureRun=page.locator(".run-output").last();
  await fixtureRun.getByRole("button",{name:"Stop",exact:true}).click();
  await expect(fixtureRun.getByRole("button",{name:"Stop",exact:true})).toHaveCount(0);
  await page.locator(".run-output").last().getByRole("button",{name:"Close"}).click();
  await page.locator(".run-close").click();
  writeFileSync(join(paths[1],"package.json"),JSON.stringify({scripts:{fixture:"node -e \"console.log('npm-ok')\""}}));
  await invoke("run_start",{id:"npm-fixture",path:paths[1],profile:{executable:"npm",
    args:["run","fixture"],cwd:".",env:{},secrets:{}}});
  let npm;
  for(let i=0;i<200;i++){
    npm=await invoke("run_snapshot",{id:"npm-fixture"});
    if(npm.finished&&npm.output.includes("npm-ok"))break;
    await sleep(100);
  }
  assert.equal(npm.code,0);assert.match(npm.output,/npm-ok/);
  await invoke("run_release",{id:"npm-fixture"});
  await invoke("run_secret_set",{reference,value:"fixture-value"});secretSaved=true;
  const id="secret-fixture";
  await invoke("run_start",{id,path:paths[1],profile:{executable:process.execPath,
    args:["-e","console.log(process.env.TEST_TOKEN==='fixture-value'?'secret-ok':'secret-failed')"],
    cwd:".",env:{},secrets:{TEST_TOKEN:reference}}});
  let snapshot;
  for(let i=0;i<100;i++){
    snapshot=await invoke("run_snapshot",{id});
    if(snapshot.finished&&snapshot.output.includes("secret-ok"))break;
    await sleep(100);
  }
  assert.equal(snapshot.code,0);assert.match(snapshot.output,/secret-ok/);
  await invoke("run_release",{id});
  await invoke("run_secret_delete",{reference});secretSaved=false;
  console.log("Windows WebView run profiles, process stop and system credentials passed.");
} finally {
  if(secretSaved&&page)await page.evaluate(reference=>window.__TAURI_INTERNALS__.invoke("run_secret_delete",{reference}),reference).catch(()=>{});
  if(child&&child.exitCode===null){
    const exited=new Promise(ok=>child.once("exit",()=>ok(true)));
    try {execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command",
      "(Get-Process -Id "+child.pid+").CloseMainWindow()"],{stdio:"ignore",timeout:10000});}catch{}
    if(!await Promise.race([exited,sleep(10000,false)])){child.kill();await sleep(1500);}
  }
  if(browser)await Promise.race([browser.close().catch(()=>{}),sleep(1500)]);
  rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:500});
}
