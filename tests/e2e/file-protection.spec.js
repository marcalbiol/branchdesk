import {test,expect} from "@playwright/test";

test("heavy folders are opt-in and sensitive previews require confirmation",async({page})=>{
  await page.addInitScript(()=>{
    window.previews=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/fixture";
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="project_files")return {entries:[
        {name:"node_modules",path:"node_modules",kind:"directory"},
        {name:".env",path:".env",kind:"file"},
        {name:".env.example",path:".env.example",kind:"file"}
      ],truncated:false};
      if(args.action==="project_file_preview"){
        window.previews.push([args.arg,JSON.parse(args.value)]);
        return {modified:"fixture"};
      }
      return {path:"/fixture",name:"fixture",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  const tree=page.getByRole("tree",{name:"Project files"});
  await expect(tree.getByText("node_modules")).toHaveCount(0);
  await page.getByTitle("Show hidden heavy folders").click();
  await expect(tree.getByText("node_modules")).toBeVisible();
  await tree.getByText(".env",{exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("credentials");
  expect(await page.evaluate(()=>window.previews)).toEqual([]);
  await page.getByRole("button",{name:"Show sensitive file"}).click();
  await expect.poll(()=>page.evaluate(()=>window.previews)).toEqual([[".env",{showHidden:true,sensitiveConfirmed:true}]]);
  await tree.getByText(".env.example",{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.previews.length)).toBe(2);
  expect(await page.evaluate(()=>window.previews[1][1].sensitiveConfirmed)).toBe(false);
});
