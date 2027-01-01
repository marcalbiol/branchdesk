import {chromium} from "@playwright/test";
import {spawn,execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createServer} from "node:net";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";

if(process.platform!=="win32")throw Error("Windows WebView2 is required");
const app=resolve("src-tauri/target/release/branchdesk.exe");
const root=mkdtempSync(join(tmpdir(),"branchdesk-perf16-"));
const repo=join(root,"repo"),profile=join(root,"webview");
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_TERMINAL_PROMPT:"0"});
const git=(...args)=>execFileSync("git",["-C",repo,...args],{env,encoding:"utf8",stdio:"pipe",timeout:60000}).trim();
const sparse=Array.from({length:50000},(_,i)=>"line "+i);
const dense=Array.from({length:1000},(_,i)=>i%2?"shared "+i:"old "+i);
const changedSparse=[...sparse],changedDense=dense.map((s,i)=>i%2?s:"new "+i);
changedSparse[10]="first edit";changedSparse[49990]="last edit";
const text=lines=>lines.join("\n")+"\n";
const samples=[];
const output=resolve(".branchdesk/validation/MAR-16");
let child,browser,port;
async function availablePort(){
  const server=createServer();
  await new Promise((ok,fail)=>server.once("error",fail).listen(0,"127.0.0.1",ok));
  const port=server.address().port;
  await new Promise(ok=>server.close(ok));
  return port;
}
async function connect(){
  for(let i=0;i<120;i++){
    try {return await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch {if(child.exitCode!==null)throw Error("Test application exited: "+child.exitCode);await sleep(500);}
  }
  throw Error("WebView2 debugging endpoint did not start");
}
function workingSet(pid){
  assert(Number.isSafeInteger(pid)&&pid>0);
  const command=[
    "$all = @(Get-CimInstance Win32_Process)",
    "$ids = [System.Collections.Generic.HashSet[int]]::new()",
    "[void]$ids.Add("+pid+")",
    "do { $added = $false; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId) -and $ids.Add([int]$p.ProcessId)) { $added = $true } } } while ($added)",
    "$p = @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)",
    "@{ workingSet = ($p | Measure-Object WorkingSet64 -Sum).Sum; privateBytes = ($p | Measure-Object PrivateMemorySize64 -Sum).Sum; processes = $p.Count } | ConvertTo-Json -Compress"
  ].join("; ");
  return JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command",command],{encoding:"utf8",timeout:30000}));
}
try {
  mkdirSync(output,{recursive:true});
  mkdirSync(repo);git("init","-b","main");
  git("config","user.name","Performance fixture");git("config","user.email","fixture@example.invalid");
  git("config","commit.gpgSign","false");git("config","core.autocrlf","false");git("config","core.hooksPath",join(root,"no-hooks"));
  writeFileSync(join(repo,"sparse.txt"),text(sparse));writeFileSync(join(repo,"dense.txt"),text(dense));
  git("add",".");git("commit","-m","fixture");
  writeFileSync(join(repo,"sparse.txt"),text(changedSparse));writeFileSync(join(repo,"dense.txt"),text(changedDense));
  port=await availablePort();
  child=spawn(app,[],{env:{...env,WEBVIEW2_USER_DATA_FOLDER:profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  browser=await connect();
  const context=browser.contexts()[0];
  const page=context.pages()[0];
  assert(page,"WebView page missing");
  await page.locator(".project-switcher .project-select-trigger").waitFor();
  await page.evaluate(path=>{
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
  },repo);
  await page.reload();
  await page.locator(".project-switcher .project-select-trigger").filter({hasText:"repo"}).waitFor({timeout:30000});
  const selectFile=async name=>page.locator(".file-row").filter({hasText:name}).click();
  const dialog=page.getByRole("dialog",{name:"Select changed lines"});
  const openDialog=async()=>{await page.getByRole("button",{name:"Select lines"}).click();await dialog.waitFor();};
  await selectFile("sparse.txt");
  await page.locator(".diff-scroll").waitFor();
  await page.waitForFunction(()=>document.querySelector(".diff-scroll")?.textContent.includes("first edit"));
  const cdp=await context.newCDPSession(page);
  const zoomSamples=[];
  async function setZoom(zoom){
    await page.evaluate(value=>window.__TAURI_INTERNALS__.invoke("plugin:webview|set_webview_zoom",{label:"main",value}),zoom);
    await sleep(500);
    return page.evaluate(()=>window.devicePixelRatio);
  }
  for(const zoom of [1,1.5]){
    zoomSamples.push({zoom,devicePixelRatio:await setZoom(zoom)});
    for(const mode of ["Split","Inline"]){
      await page.getByRole("button",{name:mode,exact:true}).click();
      const scroll=page.locator(".diff-scroll");
      await page.waitForFunction(()=>document.querySelector(".diff-scroll")?.textContent.includes("first edit"));
      await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);
      await page.waitForFunction(()=>document.querySelector(".diff-scroll")?.textContent.includes("last edit"));
      assert(await page.locator(".diff-row,.unified-line").count()<200);
    }
    await page.getByRole("button",{name:"Split",exact:true}).click();
    await page.getByRole("button",{name:"Fold unchanged"}).click();
    const folds=page.getByRole("button",{name:/Show \d+ unchanged lines/});
    await folds.first().waitFor();await folds.first().click();
    await page.getByRole("button",{name:"Fold unchanged"}).click();
    await page.locator(".diff-scroll").evaluate(el=>el.scrollTop=0);
    await page.waitForFunction(()=>document.querySelector(".diff-scroll")?.textContent.includes("first edit"));
    await page.screenshot({path:join(output,"webview-"+Math.round(zoom*100)+".png")});
  }
  assert(zoomSamples[1].devicePixelRatio>zoomSamples[0].devicePixelRatio,"WebView zoom did not change");
  await setZoom(1);
  await openDialog();
  assert(await dialog.locator(".patch-window-row").count()<100);
  await dialog.locator(".hunk-header input").first().focus();
  await page.keyboard.press("Tab");
  assert(await page.evaluate(()=>document.activeElement?.matches(".patch-line input")),"Tab did not reach a changed line");
  await dialog.locator(".hunk-header input").first().check();
  await page.screenshot({path:join(output,"partial-selection.png")});
  writeFileSync(join(repo,"sparse.txt"),text([...changedSparse,"external edit"]));
  await dialog.getByRole("button",{name:"Stage selected"}).click();
  await page.getByRole("status").filter({hasText:/changed|stale|patch/i}).waitFor({timeout:15000});
  assert.equal(git("diff","--cached","--name-only"),"");
  await dialog.getByRole("button",{name:"Cancel"}).click();
  writeFileSync(join(repo,"sparse.txt"),text(changedSparse));
  await page.getByRole("button",{name:"Refresh repository",exact:true}).count().catch(()=>0);
  await page.keyboard.press("Control+r");
  await selectFile("sparse.txt");
  await openDialog();
  await dialog.locator(".hunk-header input").first().check();
  await dialog.getByRole("button",{name:"Stage selected"}).click();
  await dialog.waitFor({state:"hidden",timeout:15000});
  const index=git("show",":sparse.txt");
  assert(index.includes("first edit")&&!index.includes("last edit"));
  assert.equal(readFileSync(join(repo,"sparse.txt"),"utf8"),text(changedSparse));
  assert.equal(git("diff","--cached","--name-only"),"sparse.txt");
  await selectFile("dense.txt");
  await page.getByText("Partial diff",{exact:false}).first().waitFor();
  await openDialog();
  assert(await dialog.locator(".patch-window-row").count()<100);
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await selectFile("sparse.txt");
  // Exercise renderer and partial dialog over at least one minute.
  const started=Date.now();
  for(let i=0;i<20;i++){
    await page.locator(".diff-scroll").evaluate(el=>el.scrollTop=el.scrollHeight);
    await openDialog();
    assert(await dialog.locator(".patch-window-row").count()<100);
    await dialog.locator(".patch-scroll").evaluate(el=>el.scrollTop=el.scrollHeight);
    await dialog.getByRole("button",{name:"Cancel"}).click();
    await cdp.send("HeapProfiler.collectGarbage");
    const heap=await cdp.send("Runtime.getHeapUsage");
    samples.push({elapsedMs:Date.now()-started,heapUsed:heap.usedSize,...workingSet(child.pid)});
    await sleep(Math.max(0,started+(i+1)*3000-Date.now()));
  }
  const result={platform:process.platform,webview:await browser.version(),zoomSamples,
    durationMs:Date.now()-started,sparseLines:50000,denseLines:1000,samples};
  writeFileSync(join(output,"desktop-results.json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify({durationMs:result.durationMs,samples:samples.length,heapMin:Math.min(...samples.map(s=>s.heapUsed)),heapMax:Math.max(...samples.map(s=>s.heapUsed)),workingSetMin:Math.min(...samples.map(s=>s.workingSet)),workingSetMax:Math.max(...samples.map(s=>s.workingSet))}));
} finally {
  if(browser)await browser.close().catch(()=>{});
  if(child&&child.exitCode===null){child.kill();await sleep(1500);}
  rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:500});
}
