import {test,expect} from "@playwright/test";

for(const [theme,width,height] of [["dark",1280,720],["light",900,620]])
test(`package scripts appear in the header and editor gutter and run only on request (${theme})`,async({page},info)=>{
  await page.setViewportSize({width,height});
  await page.addInitScript(theme=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({theme,refreshSeconds:0}));
    const content=JSON.stringify({name:"fixture",scripts:{dev:"vite",test:"node --test"}},null,2);
    window.scriptRuns=[];window.stopped=new Set();window.closeCalls=[];
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repo";
      if(cmd==="run_package_info")return {path:args.packagePath,scripts:["dev","test"],manager:"npm",available:["npm"]};
      if(cmd==="terminal_start_script"){
        window.scriptRuns.push(args);
        if(window.delayStart)await new Promise(resolve=>{window.finishStart=resolve;});
        return null;
      }
      if(cmd==="terminal_close"){window.stopped.add(args.id);window.closeCalls.push(args.id);return null;}
      if(cmd==="terminal_resize"||cmd==="terminal_ack")return null;
      if(cmd==="terminal_profiles")return [{id:"powershell",label:"PowerShell"}];
      if(cmd==="plugin:event|listen")return 1;
      if(cmd==="plugin:event|unlisten")return null;
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      if(args.action==="project_files")return {entries:[{name:"package.json",path:"package.json",kind:"file"}]};
      if(args.action==="project_file_preview")return {modified:content};
      if(args.action==="log")return [];
      if(args.action==="content")return {original:"",modified:""};
      return {path:"/repo",name:"repo",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  },theme);
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.getByLabel("Package script",{exact:true})).toHaveValue("dev");
  await expect(page.getByRole("button",{name:"Run dev"})).toHaveCSS("color",theme==="light"?"rgb(39, 131, 78)":"rgb(87, 185, 129)");
  expect(await page.evaluate(()=>window.scriptRuns.length)).toBe(0);
  await page.getByLabel("Package script",{exact:true}).selectOption("test");
  await page.getByRole("button",{name:"Run test"}).click();
  await expect(page.getByRole("button",{name:"Stop test"})).toHaveClass(/package-stop/);
  await expect(page.getByRole("button",{name:"Stop test"})).toHaveCSS("color",theme==="light"?"rgb(191, 54, 70)":"rgb(227, 91, 99)");
  await expect(page.getByLabel("Integrated terminal")).toBeVisible();
  await expect(page.getByRole("button",{name:"test · npm"})).toBeVisible();
  await page.screenshot({path:info.outputPath("package-terminal.png")});
  await page.getByRole("button",{name:"Stop test"}).click();
  await expect(page.getByRole("button",{name:"Run test"})).toHaveClass(/package-play/);
  await page.getByTitle("Hide terminal").click();
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await page.getByRole("treeitem",{name:"package.json"}).click();
  await expect(page.locator(".run-script-glyph")).toHaveCount(2,{timeout:20000});
  await page.screenshot({path:info.outputPath("package-gutter.png")});
  await page.locator(".run-script-glyph").first().click();
  await expect.poll(()=>page.evaluate(()=>window.scriptRuns.length)).toBe(2);
  await expect(page.getByLabel("Integrated terminal")).toBeVisible();
  await page.getByTitle("Hide terminal").click();
  await expect(page.locator(".run-script-stop-glyph")).toHaveCount(1);
  await page.locator(".run-script-stop-glyph").click();
  await expect(page.locator(".run-script-stop-glyph")).toHaveCount(0);
  const calls=await page.evaluate(()=>window.scriptRuns);
  expect(calls.map(c=>[c.packagePath,c.script,c.manager])).toEqual([["package.json","test","npm"],["package.json","dev","npm"]]);
  await page.evaluate(()=>{window.delayStart=true;});
  await page.getByRole("button",{name:"Run dev"}).click();
  await expect.poll(()=>page.evaluate(()=>!!window.finishStart)).toBe(true);
  await page.getByRole("button",{name:"Stop dev"}).click();
  await page.evaluate(()=>window.finishStart());
  await expect.poll(()=>page.evaluate(()=>window.closeCalls.filter(id=>id===window.scriptRuns.at(-1).id).length)).toBe(2);
});
