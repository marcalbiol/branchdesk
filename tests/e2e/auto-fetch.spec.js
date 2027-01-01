import {test, expect} from "@playwright/test";

test("automatic fetch is opt-in and uses the configured interval",async({page})=>{
  await page.addInitScript(()=>{
    window.fetchCount=0;
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repos/example";
      if(cmd==="git_request"){
        if(args.action==="fetch"){window.fetchCount++;return true;}
        if(args.action==="log")return [];
        return {path:"/repos/example",name:"example",branch:"main",branches:["main"],
          remotes:["origin"],remoteDetails:[{name:"origin",url:"https://github.com/team/example.git"}],changes:[]};
      }
    }};
  });
  await page.clock.install();
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("example");
  await page.clock.fastForward(61000);
  expect(await page.evaluate(()=>window.fetchCount)).toBe(0);
  await page.getByTitle("Settings").click();
  await page.getByLabel("Enable automatic fetch").check();
  await page.getByLabel("Auto-fetch interval (minutes)").fill("1");
  await page.getByRole("button",{name:"Done"}).click();
  await page.clock.fastForward(59000);
  expect(await page.evaluate(()=>window.fetchCount)).toBe(0);
  await page.clock.fastForward(2000);
  await expect.poll(()=>page.evaluate(()=>window.fetchCount)).toBe(1);
  await page.getByTitle("Settings").click();
  await page.getByLabel("Enable automatic fetch").uncheck();
  await page.getByRole("button",{name:"Done"}).click();
  await page.clock.fastForward(120000);
  expect(await page.evaluate(()=>window.fetchCount)).toBe(1);
});

for(const automatic of [true,false])test("a slow "+(automatic?"automatic":"manual")+" fetch does not block switching projects",async({page})=>{
  await page.addInitScript(automatic=>{
    localStorage.setItem("branchdesk.repos",JSON.stringify(["/repos/a","/repos/b"]));
    localStorage.setItem("branchdesk.settings",JSON.stringify({autoFetch:automatic,autoFetchMinutes:1,refreshSeconds:0}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repos/a";
      if(cmd==="cancel_git_reads")return;
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="fetch")return new Promise(resolve=>{window.finishFetch=resolve;});
      if(args.action==="log")return [];
      const name=args.path.split("/").pop();
      return {path:args.path,name,branch:"main",branches:["main"],remotes:["origin"],remoteDetails:[],changes:[]};
    }};
  },automatic);
  await page.clock.install();
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("a");
  if(automatic)await page.clock.fastForward(61000);
  else await page.getByRole("navigation",{name:"Git actions"}).getByRole("button",{name:"Fetch",exact:true}).click();
  await page.waitForFunction(()=>typeof window.finishFetch==="function");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByRole("button",{name:"b",exact:true}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("b");
  await page.evaluate(()=>window.finishFetch(true));
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("b");
});
