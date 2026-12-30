import {test,expect} from "@playwright/test";

test("project dropdown overlays the navbar and dismisses outside",async({page})=>{
  await page.addInitScript(()=>{
    const repos=Object.fromEntries(["nt-be","nt-fe","branchdesk","a-very-long-project-name"].map(name=>{
      const path="/repos/"+name;
      return [path,{path,name,branch:"main",branches:["main"],remotes:["origin"],
        remoteDetails:[{name:"origin",url:"https://github.com/team/"+name+".git"}],
        changes:[],aheadBehind:"0 0"}];
    }));
    const paths=Object.keys(repos);
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return paths.shift();
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"",modified:""};
        return repos[args.path];
      }
      throw Error("Unexpected command "+cmd);
    }};
  });
  await page.goto("/");
  for(let i=0;i<4;i++){
    await page.locator(".repo-picker").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
    await expect(page.locator(".repo-picker")).toContainText(["nt-be","nt-fe","branchdesk","a-very-long-project-name"][i]);
  }
  const navbar=page.getByRole("navigation",{name:"Projects"});
  const before=await navbar.boundingBox();
  await navbar.locator(".project-select-trigger").click();
  const menu=navbar.locator(".project-menu");
  await expect(menu.locator(".project-menu-row")).toHaveCount(4);
  expect((await navbar.boundingBox()).height).toBe(before.height);
  expect(await menu.evaluate(el=>el.scrollWidth===el.clientWidth)).toBe(true);
  await page.locator(".workspace-bar").click();
  await expect(menu).toBeHidden();
  await navbar.locator(".project-select-trigger").click();
  await page.getByRole("heading",{name:"Local changes"}).click();
  await expect(menu).toBeHidden();
  await page.getByTitle("Settings").click();
  await page.getByLabel("Project navigation").selectOption("tabs");
  await page.getByRole("button",{name:"Done"}).click();
  const tabs=navbar.locator(".project-nav-tabs");
  await expect(tabs.locator(".project-tab-wrap")).toHaveCount(4);
  expect(await tabs.evaluate(el=>el.scrollWidth===el.clientWidth)).toBe(true);
  for(const tab of await tabs.locator(".project-tab-wrap").all()){
    const box=await tab.boundingBox(),remove=await tab.getByRole("button",{name:/Remove project/}).boundingBox();
    expect(remove.x+remove.width).toBeLessThanOrEqual(box.x+box.width);
  }
});
