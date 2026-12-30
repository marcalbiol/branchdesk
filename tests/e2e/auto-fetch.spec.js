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
  await page.locator(".repo-picker").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".repo-picker")).toContainText("example");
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
