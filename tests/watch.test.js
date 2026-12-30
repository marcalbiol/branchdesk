import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {createServer} from "vite";
import config, {ignoredNativeFiles} from "../vite.config.js";

test("native paths are excluded on Windows and POSIX",()=>{
  for(const path of ["src-tauri","C:\\work\\src-tauri\\target\\debug\\build_script_build.exe","/work/src-tauri/target/debug/file"])
    assert.equal(ignoredNativeFiles.test(path),true,path);
  assert.equal(ignoredNativeFiles.test("/work/src/native.js"),false);
});

test("Vite observes frontend changes without watching Rust build outputs",async()=>{
  const root=await mkdtemp(join(tmpdir(),"branchdesk-watch-"));
  let server;
  try {
    await mkdir(join(root,"src"),{recursive:true});
    await mkdir(join(root,"src-tauri","target","debug"),{recursive:true});
    await writeFile(join(root,"index.html"),"<html></html>");
    server=await createServer({configFile:false,root,logLevel:"silent",
      server:{middlewareMode:true,watch:config.server.watch},appType:"custom"});
    const events=[];
    server.watcher.on("all",(event,path)=>events.push([event,path.replaceAll("\\","/")]));
    await delay(500);
    await writeFile(join(root,"src","example.js"),"export const value = 1");
    await writeFile(join(root,"src-tauri","target","debug","build_script_build.exe"),"test");
    for(let i=0;i<30&&!events.some(([,p])=>p.endsWith("/src/example.js"));i++)await delay(100);
    await delay(300);
    assert.ok(events.some(([,p])=>p.endsWith("/src/example.js")),"frontend change must be observed");
    assert.ok(!events.some(([,p])=>p.includes("/src-tauri/")),"native outputs must be ignored");
    assert.ok(!Object.keys(server.watcher.getWatched()).some(p=>p.replaceAll("\\","/").includes("/src-tauri")));
  } finally {await server?.close();await rm(root,{recursive:true,force:true});}
});
