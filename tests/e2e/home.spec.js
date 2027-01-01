import {test,expect} from "@playwright/test";

test("home offers open and clone and returns from a project",async({page})=>{
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repos/home-test";
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"",modified:""};
        return {path:args.path,name:"home-test",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[],aheadBehind:"0 0"};
      }
      throw Error(cmd);
    }};
  });
  await page.goto("/?home=1");
  await expect(page.getByRole("heading",{name:"Welcome to Branchdesk"})).toBeVisible();
  await page.getByRole("button",{name:/Clone repository/}).click();
  await expect(page.getByRole("dialog",{name:"Connect repository"})).toBeVisible();
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:/Open repository/}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("home-test");
  await page.getByTitle("Workspace home").click();
  await expect(page.locator(".home-project-open")).toContainText("home-test");
  await page.locator(".home-project-open").click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("home-test");
});
