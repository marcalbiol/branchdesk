import {chromium,expect} from "@playwright/test";
import {execFileSync,spawn} from "node:child_process";
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";

if(process.platform!=="win32")throw Error("Windows WebView2 is required");
const root=mkdtempSync(join(tmpdir(),"Branchdesk push review "));
const repo=join(root,"repo"),remote=join(root,"remote.git");
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),GIT_ALLOW_PROTOCOL:"file",
  GIT_TERMINAL_PROMPT:"0",WEBVIEW2_USER_DATA_FOLDER:join(root,"profile")});
const git=(...args)=>execFileSync("git",["-C",repo,...args],{env,encoding:"utf8",stdio:"pipe",timeout:60000}).trim();
let child,browser;
try{
  mkdirSync(repo);git("init","-b","topic");git("init","--bare",remote);
  git("config","user.name","Fixture");git("config","user.email","fixture@example.invalid");
  git("config","commit.gpgsign","false");git("config","core.hooksPath",join(root,"no-hooks"));
  git("remote","add","origin",remote);
  const commit=text=>{writeFileSync(join(repo,"file.txt"),text+"\n");git("add","file.txt");git("commit","-m",text);return git("rev-parse","HEAD");};
  const base=commit("base");git("push","-u","origin","topic");const second=commit("second");
  const server=createServer();await new Promise((ok,fail)=>server.once("error",fail).listen(0,"127.0.0.1",ok));
  const port=server.address().port;await new Promise(ok=>server.close(ok));
  child=spawn(process.env.BRANCHDESK_RELEASE_EXE||resolve("src-tauri/target/debug/branchdesk.exe"),[],{
    env:{...env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:"--remote-debugging-port="+port},stdio:"ignore"});
  for(let i=0;i<120&&!browser;i++){
    try{browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:1000});}
    catch{if(child.exitCode!==null)throw Error("Application exited: "+child.exitCode);await sleep(500);}
  }
  if(!browser)throw Error("WebView2 connection failed");
  const page=browser.contexts()[0].pages()[0];await page.locator(".brand").waitFor();
  await page.evaluate(path=>localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[{
    id:"local",label:"Local repositories",projects:[{path,name:"repo"}]}],activeGroup:"local",activePath:path})),repo);
  await page.reload();
  const open=async()=>{await page.getByRole("button",{name:/^Push/}).first().click();return page.getByRole("dialog",{name:"Push commits"});};
  let dialog=await open();await expect(dialog.getByText("second")).toBeVisible();
  await dialog.getByText("file.txt").click();await expect(dialog.getByRole("region",{name:"File preview"})).toBeVisible();
  await dialog.getByRole("button",{name:"Push",exact:true}).click();await expect(dialog).toHaveCount(0);
  const remoteHead=()=>git("--git-dir",remote,"rev-parse","refs/heads/topic");
  assert.equal(remoteHead(),second);
  git("reset","--hard",base);const replacement=commit("replacement");
  await page.reload();dialog=await open();await expect(dialog.getByText("replacement")).toBeVisible();
  await dialog.getByRole("button",{name:"Push options"}).click();await dialog.getByRole("menuitem",{name:"Force Push"}).click();
  assert.equal(remoteHead(),second);
  await dialog.getByRole("button",{name:"Confirm force push"}).click();await expect(dialog).toHaveCount(0);
  assert.equal(remoteHead(),replacement);
  console.log("Native WebView push review: normal and force-with-lease passed against a disposable remote.");
}finally{
  if(browser)await Promise.race([browser.close().catch(()=>{}),sleep(1500)]);
  if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(ok=>child.once("exit",ok)),sleep(3000)]);}
  try{rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:300});}catch(error){console.warn("Temporary cleanup:",error.message);}
}
