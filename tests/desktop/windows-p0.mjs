import {chromium,expect} from "@playwright/test";
import {spawn,execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir,cpus,totalmem,release} from "node:os";
import {join,resolve} from "node:path";
import {createServer} from "node:net";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";

if(process.platform!=="win32")throw Error("Windows WebView2 is required");
const root=mkdtempSync(join(tmpdir(),"Branchdesk P0 "));
const gitPath=name=>join(root,name).replaceAll("\\","/");
const A=gitPath("A"), B=gitPath("B"), C=gitPath("Conflict"), profile=join(root,"webview");
const output=resolve(".branchdesk/validation/MAR-14");
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_TERMINAL_PROMPT:"0",GIT_ALLOW_PROTOCOL:"file"});
const git=(repo,...args)=>execFileSync("git",["-C",repo,...args],{env,encoding:"utf8",stdio:"pipe",timeout:60000}).trim();
const write=(repo,file,text)=>writeFileSync(join(repo,file),text,"utf8");
const init=repo=>{
  mkdirSync(repo);git(repo,"init","-b","main");
  for(const [key,value] of Object.entries({"user.name":"Fixture","user.email":"fixture@example.invalid","commit.gpgSign":"false","core.autocrlf":"false","core.hooksPath":join(root,"no-hooks")}))
    git(repo,"config","--local",key,value);
};
const commit=(repo,message)=>{git(repo,"add","--all");git(repo,"commit","-m",message);};
function expectedConflict(repo,...args){
  let failed=false;
  try{git(repo,...args);}catch(e){if(e.status!==1)throw e;failed=true;}
  assert(failed&&git(repo,"ls-files","-u"),"Expected unmerged index entries");
}
async function availablePort(){
  const s=createServer();await new Promise((ok,fail)=>s.once("error",fail).listen(0,"127.0.0.1",ok));
  const port=s.address().port;await new Promise(ok=>s.close(ok));return port;
}
function groupMemory(pid){
  const cmd=[
    "$all = @(Get-CimInstance Win32_Process)",
    "$ids = [System.Collections.Generic.HashSet[int]]::new()",
    "[void]$ids.Add("+pid+")",
    "do { $added = $false; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId) -and $ids.Add([int]$p.ProcessId)) { $added = $true } } } while ($added)",
    "$p = @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)",
    "@{ workingSet = ($p | Measure-Object WorkingSet64 -Sum).Sum; privateBytes = ($p | Measure-Object PrivateMemorySize64 -Sum).Sum; cpuSeconds = ($p | Measure-Object CPU -Sum).Sum; processes = $p.Count } | ConvertTo-Json -Compress"
  ].join("; ");
  return JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command",cmd],{encoding:"utf8",timeout:30000}));
}
const result={checks:[],latencies:[],zoom:[],machine:{cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),windows:release(),node:process.version}};
let child,browser,page;
const watchdog=setTimeout(()=>{
  console.error("Windows P0 validation exceeded 420 seconds");
  if(child&&child.exitCode===null)child.kill();
  process.exit(1);
},420000);
try{
  mkdirSync(output,{recursive:true});
  result.machine.git=execFileSync("git",["--version"],{encoding:"utf8"}).trim();
  init(A);write(A,"fixture.txt","base\n");commit(A,"base");
  git(A,"worktree","add","-b","topic",B);
  write(A,"fixture.txt","only A\n");write(B,"fixture.txt","only B\n");
  init(C);write(C,"conflict.txt","base\n");commit(C,"base");
  git(C,"switch","-c","topic");write(C,"conflict.txt","theirs\n");commit(C,"topic");
  git(C,"switch","main");write(C,"conflict.txt","ours\n");commit(C,"main");
  const originalHead=git(C,"rev-parse","HEAD");expectedConflict(C,"merge","topic");
  const port=await availablePort();
  child=spawn(process.env.BRANCHDESK_RELEASE_EXE||resolve("src-tauri/target/release/branchdesk.exe"),[],{env:{...env,WEBVIEW2_USER_DATA_FOLDER:profile,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  for(let i=0;i<120&&!browser;i++){
    try{browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch(e){if(child.exitCode!==null)throw Error("App exited "+child.exitCode);await sleep(500);}
  }
  assert(browser,"WebView2 connection failed");
  result.webview=await browser.version();
  page=browser.contexts()[0].pages()[0];
  await page.locator(".brand").waitFor();
  await page.evaluate(({A,B,C})=>{
    const projects=[[A,"A"],[B,"B"],[C,"Conflict"]].map(([path,name])=>({path,name,context:{}}));
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[{id:"local",label:"Local repositories",projects}],activeGroup:"local",activePath:A}));
  },{A,B,C});
  await page.reload();
  const repoName=name=>expect(page.locator(".project-switcher .project-select-trigger")).toHaveText(name,{timeout:20000});
  const select=async name=>{
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("region",{name:"Local repositories",exact:true}).getByText(name,{exact:true}).click();
    await repoName(name);
  };
  const diff=async text=>expect(page.locator(".diff-scroll")).toContainText(text,{timeout:15000});
  await repoName("A");await diff("only A");
  await page.locator("#commit-msg").fill("draft A");
  await select("B");await diff("only B");await page.locator("#commit-msg").fill("draft B");
  await select("A");await expect(page.locator("#commit-msg")).toHaveValue("draft A");await diff("only A");
  for(let i=0;i<20;i++){
    const name=i%2?"A":"B";const start=performance.now();
    await select(name);await diff("only "+name);
    await expect(page.locator("#commit-msg")).toHaveValue("draft "+name);
    result.latencies.push(performance.now()-start);
  }
  result.checks.push("A-B-A project switches, diff and draft isolation");
  console.log("Project switching passed.");
  await page.locator(".file-row").filter({hasText:"fixture.txt"}).getByTitle("Stage file").click();
  await expect(page.locator(".commit-btn")).toBeEnabled();
  assert.equal(git(A,"show",":fixture.txt"),"only A");assert.equal(git(B,"diff","--cached","--name-only"),"");
  await page.locator(".commit-btn").click();
  await expect.poll(()=>git(A,"log","-1","--format=%s"),{timeout:20000}).toBe("draft A");
  assert.equal(git(A,"show","HEAD:fixture.txt"),"only A");
  assert.equal(git(A,"status","--porcelain"),"");assert.equal(git(B,"diff","--cached","--name-only"),"");
  result.checks.push("Real staging, isolated index, commit and HEAD");
  await select("Conflict");
  await page.getByTitle("Edit and resolve conflict").click();
  const dialog=page.getByRole("dialog",{name:"Resolve merge conflict"});
  await dialog.getByRole("button",{name:"Accept yours"}).click();
  const conflictFile=join(C,"conflict.txt");
  const external=readFileSync(conflictFile,"utf8")+"external\n";writeFileSync(conflictFile,external);
  await dialog.getByRole("button",{name:"Apply and mark resolved"}).click();
  await expect(page.getByRole("status").filter({hasText:"changed externally"})).toBeVisible({timeout:15000});
  assert.equal(readFileSync(conflictFile,"utf8"),external);assert(git(C,"ls-files","-u"));
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await page.getByTitle("Edit and resolve conflict").click();
  await dialog.getByRole("button",{name:"Accept yours"}).click();
  await dialog.getByRole("button",{name:"Apply and mark resolved"}).click();
  await expect(dialog).toBeHidden({timeout:15000});
  assert.equal(git(C,"ls-files","-u"),"");assert(readFileSync(conflictFile,"utf8").includes("external"));
  await page.getByRole("button",{name:"Abort",exact:true}).click();
  await page.getByRole("dialog",{name:"Confirm history operation"}).getByRole("button",{name:"Confirm"}).click();
  await expect.poll(()=>git(C,"rev-parse","HEAD"),{timeout:15000}).toBe(originalHead);
  await expect(page.getByRole("button",{name:"Abort",exact:true})).toBeHidden();
  assert.equal(git(C,"status","--porcelain"),"");
  result.checks.push("Stale conflict rejected, fresh resolution staged, merge aborted");
  git(C,"switch","topic");expectedConflict(C,"rebase","main");
  await page.keyboard.press("Control+r");
  await page.getByRole("button",{name:"Abort",exact:true}).click();
  await page.getByRole("dialog",{name:"Confirm history operation"}).getByRole("button",{name:"Confirm"}).click();
  await expect(page.getByRole("button",{name:"Abort",exact:true})).toBeHidden({timeout:15000});
  assert.equal(git(C,"branch","--show-current"),"topic");assert.equal(git(C,"status","--porcelain"),"");
  result.checks.push("Rebase conflict aborted");
  const topicHead=git(C,"rev-parse","HEAD");
  await page.getByRole("button",{name:"Browse current branch"}).click();
  await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"Compare with current"}).click();
  await expect(page.getByRole("heading",{name:"Compare branches"})).toBeVisible();
  await expect(page.locator(".revision-diff")).toContainText("ours");
  assert.equal(git(C,"rev-parse","HEAD"),topicHead);
  assert.equal(git(C,"status","--porcelain"),"");
  result.checks.push("Branch comparison reads the real diff without changing HEAD or the working tree");
  console.log("Git mutation and conflict checks passed.");
  await select("A");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Local changes"}).click();
  await page.getByRole("navigation",{name:"Git actions"}).getByRole("button",{name:"Terminal",exact:true}).click();
  const terminal=page.getByLabel("Integrated terminal");await terminal.waitFor();
  await terminal.getByRole("button",{name:"Close terminal A"}).waitFor();
  await terminal.getByTitle("New terminal").click();
  await expect(terminal.getByRole("button",{name:"Close terminal A"})).toHaveCount(2);
  const activeTerminal=terminal.locator(".xterm-rows:visible");
  await expect(activeTerminal).toContainText("PS ",{timeout:20000});
  await terminal.locator(".xterm-screen:visible").click();
  await page.keyboard.type("Write-Output ([string][char]0x00F1 + [char]0x03BB)");
  await page.keyboard.press("Enter");
  await expect(activeTerminal).toContainText("ñλ",{timeout:20000});
  const resize=await terminal.getByRole("button",{name:"Resize Terminal"}).boundingBox(), before=await terminal.boundingBox();
  await page.mouse.move(resize.x+30,resize.y+2);await page.mouse.down();
  await page.mouse.move(resize.x+30,resize.y-55,{steps:5});await page.mouse.up();
  const after=await terminal.boundingBox();assert(after.height>before.height);
  const activeTab=terminal.locator(".terminal-tab.active");
  await activeTab.getByRole("button",{name:"Close terminal A"}).click();
  const confirm=page.getByRole("alertdialog",{name:"Close terminal"});
  await confirm.getByRole("button",{name:"Cancel"}).click();
  await activeTab.getByRole("button",{name:"Close terminal A"}).click();
  await confirm.getByRole("button",{name:"Close terminal"}).click();
  await terminal.getByTitle("Hide terminal").click();
  await page.getByRole("button",{name:"Open terminal"}).click();
  await expect(terminal).toBeVisible();
  await expect(terminal.getByRole("button",{name:"Close terminal A"})).toHaveCount(1);
  result.checks.push("Native PTY startup, PowerShell input and Unicode output, multiple sessions, hide, reopen and close confirmation");
  console.log("Windows flows passed; measuring WebView zoom and idle process group.");
  for(const zoom of [1,1.5]){
    await page.evaluate(value=>window.__TAURI_INTERNALS__.invoke("plugin:webview|set_webview_zoom",{label:"main",value}),zoom);
    await sleep(500);
    result.zoom.push({zoom,devicePixelRatio:await page.evaluate(()=>devicePixelRatio)});
    await page.screenshot({path:join(output,"workspace-"+Math.round(zoom*100)+".png")});
    await page.getByRole("button",{name:"Inline",exact:true}).click();
    await page.getByRole("button",{name:"Split",exact:true}).click();
  }
  assert(result.zoom[1].devicePixelRatio>result.zoom[0].devicePixelRatio);
  await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke("plugin:webview|set_webview_zoom",{label:"main",value:1}));
  result.checks.push("WebView zoom 100% and 150%, split and inline");
  const startMemory=groupMemory(child.pid);await sleep(60000);const idleMemory=groupMemory(child.pid);
  result.idle={durationSeconds:60,start:startMemory,end:idleMemory,cpuOneCorePercent:(idleMemory.cpuSeconds-startMemory.cpuSeconds)/60*100};
  const sorted=[...result.latencies].sort((a,b)=>a-b);
  result.medianMs=(sorted[9]+sorted[10])/2;result.p95Ms=sorted[18];
  writeFileSync(join(output,"results.json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify({checks:result.checks,medianMs:result.medianMs,p95Ms:result.p95Ms,idle:result.idle}));
}catch(e){
  if(page)await page.screenshot({path:join(output,"failure.png")}).catch(()=>{});
  throw e;
}finally{
  clearTimeout(watchdog);
  if(browser)await browser.close().catch(()=>{});
  if(child&&child.exitCode===null){child.kill();await sleep(1500);}
  rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:500});
}
