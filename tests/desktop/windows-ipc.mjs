import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root=mkdtempSync(join(tmpdir(),"Branchdesk IPC ")), repo=join(root,"repo");
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0"});
const git=(...args)=>execFileSync("git",["-C",repo,...args],{env,stdio:"pipe",encoding:"utf8",timeout:120000}).trim();
const write=(name,data)=>writeFileSync(join(repo,name),data);
const stats=values=>{
  const sorted=[...values].sort((a,b)=>a-b);
  return {samplesMs:values,p50Ms:(sorted[9]+sorted[10])/2,p95Ms:sorted[18]};
};
let child,browser;
try {
  mkdirSync(repo); git("init","-b","main");
  for(const [k,v] of Object.entries({"user.name":"Fixture","user.email":"fixture@example.invalid",
    "commit.gpgSign":"false","core.autocrlf":"false","core.hooksPath":join(root,"no-hooks")}))git("config","--local",k,v);
  mkdirSync(join(repo,"files"));
  for(let i=0;i<1500;i++)write("files/file-"+i+".txt","line "+i+"\n");
  write("old.txt","rename\n"); write("crlf.txt","one\r\ntwo\r\n"); write("binary.bin",Buffer.from([0,1,2]));
  git("add","."); git("commit","-m","fixture");
  git("mv","old.txt","renamed.txt"); write("crlf.txt","one\r\nthree\r\n");
  write("binary.bin",Buffer.from([0,3,4])); write("files/file-10.txt","changed\n");
  const server=createServer(); await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const port=server.address().port; await new Promise(ok=>server.close(ok));
  child=spawn(process.env.BRANCHDESK_RELEASE_EXE||resolve("src-tauri/target/release/branchdesk.exe"),[],{
    env:{...env,WEBVIEW2_USER_DATA_FOLDER:join(root,"profile"),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  for(let i=0;i<120&&!browser;i++){
    try {browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch {if(child.exitCode!==null)throw Error("Desktop exited");await sleep(500);}
  }
  assert(browser,"WebView connection failed");
  const page=browser.contexts()[0].pages()[0];
  await page.locator("body").waitFor();
  const paths=["renamed.txt","crlf.txt","binary.bin","files/file-10.txt"];
  const invoke=(action,arg="")=>page.evaluate(args=>window.__TAURI_INTERNALS__.invoke("git_request",args),
    {path:repo,action,arg,value:"work"});
  const read=path=>invoke("content",path);
  const expected=await Promise.all(paths.map(read));
  assert.equal(expected[1].modified,"one\r\nthree\r\n"); assert.equal(expected[2].binary,true);
  const modes={
    sequential:async()=>{const out=[];for(const path of paths)out.push(await read(path));return out;},
    parallel2:async()=>[...await Promise.all(paths.slice(0,2).map(read)),...await Promise.all(paths.slice(2).map(read))],
    parallel4:()=>Promise.all(paths.map(read))
  };
  const samples=Object.fromEntries(Object.keys(modes).map(k=>[k,[]])),status=[];
  for(let round=0;round<20;round++){
    const keys=Object.keys(modes);
    for(let i=0;i<keys.length;i++){
      const key=keys[(i+round)%keys.length],start=performance.now(),out=await modes[key]();
      samples[key].push(performance.now()-start); assert.deepEqual(out,expected);
    }
    const start=performance.now(),state=await invoke("status");
    status.push(performance.now()-start);
    assert(state.changes.some(c=>c.path==="renamed.txt"));
  }
  const revision=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  const result={revision,fixtureRevision:git("rev-parse","HEAD"),webview:await browser.version(),files:1503,
    rounds:20,paths,content:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,stats(v)])),status:stats(status)};
  const output=resolve(".branchdesk/validation/MAR-19"); mkdirSync(output,{recursive:true});
  writeFileSync(join(output,"ipc.json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
} finally {
  if(child&&child.exitCode===null){child.kill();await sleep(2000);}
  if(browser)await Promise.race([browser.close().catch(()=>{}),sleep(1500)]);
  rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:500});
}
