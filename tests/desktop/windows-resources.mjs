import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root=mkdtempSync(join(tmpdir(),"Branchdesk resources ")),repo=join(root,"repo");
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0"});
let child,browser;
function memory(pid){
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
  mkdirSync(repo);
  execFileSync("git",["-C",repo,"init","-b","main"],{env,stdio:"pipe"});
  const server=createServer();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const port=server.address().port;await new Promise(ok=>server.close(ok));
  child=spawn(process.env.BRANCHDESK_RELEASE_EXE||resolve("src-tauri/target/release/branchdesk.exe"),[],{
    env:{...env,WEBVIEW2_USER_DATA_FOLDER:join(root,"profile"),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  for(let i=0;i<120&&!browser;i++){
    try {browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch {if(child.exitCode!==null)throw Error("Desktop exited");await sleep(500);}
  }
  assert(browser,"WebView connection failed");
  const page=browser.contexts()[0].pages()[0];await page.locator("body").waitFor();
  const before=memory(child.pid);
  const result=await page.evaluate(async path=>{
    const api=window.__TAURI_INTERNALS__,id=crypto.randomUUID();
    const invoke=(cmd,args)=>api.invoke(cmd,args);
    let total=0,pending=0,peak=0,timer,tail="",finish,fail,answered=false;
    const done=new Promise((ok,no)=>{finish=ok;fail=no;});
    const decoder=new TextDecoder();
    function ack(){
      clearTimeout(timer);timer=undefined;
      if(!pending)return;
      const bytes=pending;pending=0;
      invoke("terminal_ack",{id,bytes}).catch(fail);
    }
    const handler=api.transformCallback(event=>{
      if(event.payload.id!==id)return;
      const bytes=event.payload.data;total+=bytes.length;pending+=bytes.length;peak=Math.max(peak,pending);
      tail=(tail+decoder.decode(Uint8Array.from(bytes),{stream:true})).slice(-2048);
      // ConPTY requests a cursor position before starting the shell.
      if(!answered&&tail.includes("\x1b[6n")){
        answered=true;invoke("terminal_write",{id,data:"\x1b[1;1R"}).catch(fail);
      }
      if(pending>=65536)ack();else if(timer===undefined)timer=setTimeout(ack,50);
      if(tail.includes("BRANCHDESK_PTY_DONE"))finish();
    });
    const listener=await invoke("plugin:event|listen",{event:"terminal-output",target:{kind:"Any"},handler});
    const timeout=setTimeout(()=>fail(Error("PTY output timed out, bytes="+total+", cursor="+answered)),45000);
    const start=performance.now();
    try {
      await invoke("terminal_start",{id,path,shell:"cmd",rows:24,cols:80});
      await invoke("terminal_write",{id,data:"for /L %i in (1,1,12000) do @echo BRANCHDESK_PTY_LINE_%i_abcdefghijklmnopqrstuvwxyz\r"});
      await invoke("terminal_write",{id,data:"echo BRANCHDESK_PTY_D^ONE\r"});
      await done;
      const pty={bytes:total,elapsedMs:performance.now()-start,peakPendingBytes:peak};
      const workspace={};
      for(const size of [20,100,1000]){
        const projects=Array.from({length:size},(_,i)=>({path:"C:/projects/"+i,name:"Project "+i,branch:"main",context:{message:""}}));
        const value={groups:[{id:"local",label:"Local",projects}],activeGroup:"local",activePath:projects[0].path};
        const key="branchdesk.benchmark",times=[];
        let bytes=0;
        for(let i=0;i<50;i++){
          projects[0].context.message="draft "+i;
          const before=performance.now(),serialized=JSON.stringify(value);
          if(localStorage.getItem(key)!==serialized)localStorage.setItem(key,serialized);
          times.push(performance.now()-before);bytes=serialized.length;
        }
        times.sort((a,b)=>a-b);workspace[size]={characters:bytes,p50Ms:times[24],p95Ms:times[47]};
        localStorage.removeItem(key);
      }
      return {pty,workspace};
    } finally {
      clearTimeout(timeout);clearTimeout(timer);
      await invoke("terminal_close",{id}).catch(()=>{});
      await invoke("plugin:event|unlisten",{event:"terminal-output",eventId:listener}).catch(()=>{});
    }
  },repo);
  result.memory={before,after:memory(child.pid)};
  assert(result.pty.bytes>256*1024,"Expected output exceeding the window");
  assert(result.pty.peakPendingBytes<=256*1024,"Output window exceeded");
  const output=resolve(".branchdesk/validation/MAR-20");mkdirSync(output,{recursive:true});
  writeFileSync(join(output,"resources.json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
} finally {
  if(child&&child.exitCode===null){child.kill();await sleep(2000);}
  if(browser)await Promise.race([browser.close().catch(()=>{}),sleep(1500)]);
  rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:500});
}
