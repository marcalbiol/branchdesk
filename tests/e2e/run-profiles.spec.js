import {test,expect} from "@playwright/test";

for(const [theme,width,height] of [["dark",1280,720],["light",900,620]])
test(`execution profiles require an explicit start and show output (${theme})`,async({page},info)=>{
  await page.setViewportSize({width,height});
  await page.addInitScript(theme=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({theme,refreshSeconds:0}));
    window.runCalls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repos/example";
      if(cmd==="run_package_info")throw Error("No package.json in this fixture");
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        return {path:"/repos/example",name:"example",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
      }
      if(cmd.startsWith("run_")){
        window.runCalls.push({cmd,args});
        if(cmd==="run_snapshot")return {output:"build completed",code:0,finished:true};
        return null;
      }
      throw Error("Unexpected "+cmd);
    }};
  },theme);
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Run configurations"}).click();
  await page.getByRole("button",{name:"New configuration"}).click();
  await page.getByLabel("Name",{exact:true}).fill("Build");
  await page.getByLabel("Executable",{exact:true}).fill("tool");
  await page.getByLabel("Arguments (JSON array)").fill('["two words"]');
  await page.screenshot({path:info.outputPath("run-profile-form.png")});
  await page.getByRole("button",{name:"Save configuration"}).click();
  expect(await page.evaluate(()=>window.runCalls.length)).toBe(0);
  await page.getByRole("button",{name:"Start Build"}).click();
  await expect(page.getByText("build completed")).toBeVisible();
  expect(await page.evaluate(()=>window.runCalls.find(c=>c.cmd==="run_start").args.profile.args)).toEqual(["two words"]);
  await page.getByRole("button",{name:"Close",exact:true}).last().click();
  await page.getByRole("button",{name:"Close",exact:true}).first().click();
});
