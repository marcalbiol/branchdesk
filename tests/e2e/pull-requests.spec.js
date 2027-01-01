import {test,expect} from "@playwright/test";

test("pull request view discovers and searches public provider requests",async({page})=>{
  await page.addInitScript(()=>{
    const state={path:"/repos/demo",name:"demo",branch:"main",branches:["main"],remotes:["origin"],
      remoteDetails:[{name:"origin",url:"https://github.com/acme/demo.git"}],changes:[]};
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      if(cmd==="git_request")return state;
      throw Error(cmd);
    }};
  });
  await page.route("https://api.github.com/repos/acme/demo/pulls**",route=>route.fulfill({status:200,json:[
    {number:14,title:"Improve branch selector",user:{login:"ana"},head:{ref:"feature/selector"},base:{ref:"main"},state:"open",html_url:"https://github.com/acme/demo/pull/14",updated_at:"2026-01-01T10:00:00Z"},
    {number:13,title:"Old merged work",user:{login:"marc"},head:{ref:"old"},base:{ref:"main"},state:"closed",merged_at:"2025-01-01T10:00:00Z",html_url:"https://github.com/acme/demo/pull/13",updated_at:"2025-01-01T10:00:00Z"}
  ]}));
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Pull requests"}).click();
  await expect(page.getByRole("link",{name:/Improve branch selector/})).toBeVisible();
  await expect(page.getByText("feature/selector → main")).toBeVisible();
  await page.getByRole("searchbox",{name:"Search pull requests"}).fill("ana");
  await expect(page.getByRole("link",{name:/Improve branch selector/})).toBeVisible();
  await page.getByRole("searchbox",{name:"Search pull requests"}).fill("");
  await page.getByRole("tab",{name:"Merged"}).click();
  await expect(page.getByRole("link",{name:/Old merged work/})).toBeVisible();
  await expect(page.getByRole("link",{name:/Improve branch selector/})).toHaveCount(0);
});
