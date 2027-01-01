import {fixture} from "./fixture.mjs";
import {resolve} from "node:path";
import {accessSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";

const application=resolve("src-tauri/target/release/branchdesk"+(process.platform==="win32"?".exe":""));
accessSync(application);
async function request(path,body){
  const response=await fetch("http://127.0.0.1:4444"+path,{
    method:body?"POST":"DELETE",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  const {value}=await response.json();
  if(!response.ok||value?.error)throw Error(value?.message||"Driver failed");
  return value;
}
async function until(check){
  for(let i=0;i<100;i++){
    if(await check())return;
    await sleep(100);
  }
  throw Error("Timeout: "+check);
}

await fixture(async({repo,local})=>{
  const {sessionId}=await request("/session",{capabilities:{alwaysMatch:{"tauri:options":{application}}}});
  const path="/session/"+sessionId;
  const js=(script,...args)=>request(path+"/execute/sync",{script,args});
  try {
    await until(()=>js("return !!document.querySelector('.project-switcher .project-select-trigger')"));
    await js(`
      if(localStorage.getItem('branchdesk.workspace') &&
          JSON.parse(localStorage.getItem('branchdesk.workspace')).activePath)
        throw Error('Use an empty test profile');
      localStorage.setItem('branchdesk.workspace',JSON.stringify({
        groups:[],activeGroup:'',activePath:arguments[0]}));
    `,repo);
    await request(path+"/refresh",{});
    await until(()=>js(`return document.querySelector('.project-switcher .project-select-trigger')?.textContent.includes('sample')
      && document.querySelector('.file-row')?.textContent.includes('fixture.txt')`));
    await js("document.querySelector('.workspace-actions summary').click()");
    await until(()=>js(`const button=document.querySelector('[title="Stage all working tree changes"]');
      if(!button||button.disabled)return false;
      button.click();return true;`));
    await until(()=>local("diff","--cached","--name-only")==="fixture.txt");
    assert.equal(local("show",":fixture.txt"),"edited");
    await js(`const field=document.querySelector('#commit-msg');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'desktop test');
      field.dispatchEvent(new Event('input',{bubbles:true}));`);
    await until(()=>js(`const button=document.querySelector('.commit-btn:enabled');
      if(!button)return false;
      button.click();return true;`));
    await until(()=>local("log","-1","--format=%s")==="desktop test");
    assert.equal(local("status","--porcelain"),"");
    assert.equal(local("show","HEAD:fixture.txt"),"edited");
    await until(()=>js("return document.body.innerText.includes('Your working tree is clean.')"));
  } finally {
    try { await js("localStorage.removeItem('branchdesk.workspace');localStorage.removeItem('branchdesk.repos')"); }
    finally { await request(path); }
  }
});
