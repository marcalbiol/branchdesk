import {test, expect} from "@playwright/test";

test("repository tools navigate and guard mutations",async({page})=>{
  await page.addInitScript(()=>{
    window.calls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repo";
      if(cmd!=="git_request")return;
      window.calls.push(args);
      switch(args.action){
        case "log":return [];
        case "worktree_list":return [{path:"/repo",branch:"main",locked:false}];
        case "reflog":return [{reference:"HEAD@{0}",hash:"a".repeat(40),message:"commit: initial"}];
        case "tag_list":return [{name:"v1",hash:"a".repeat(40)}];
        case "blame":return [{hash:"a".repeat(40),author:"Alice",line:1,text:"hello"}];
        case "tag_delete":case "recover_branch":return true;
        default:return {path:"/repo",name:"repo",branch:"main",branches:["main","feature"],remotes:[],changes:[]};
      }
    }};
  });
  await page.goto("/");
  await page.locator(".repo-picker").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("button",{name:"Repository tools"}).click();
  await expect(page.getByText("/repo",{exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Reflog"}).click();
  await page.getByRole("button",{name:"Recover as branch"}).click();
  await page.getByPlaceholder("New branch name").fill("recovered");
  await page.getByRole("button",{name:"Confirm"}).click();
  await expect.poll(()=>page.evaluate(()=>window.calls.some(c=>c.action==="recover_branch"))).toBe(true);
  await page.getByRole("tab",{name:"Tags"}).click();
  await page.getByRole("button",{name:"Delete",exact:true}).click();
  await page.getByRole("button",{name:"Cancel"}).click();
  expect(await page.evaluate(()=>window.calls.some(c=>c.action==="tag_delete"))).toBe(false);
  await page.getByRole("tab",{name:"Blame"}).click();
  await page.getByPlaceholder("Repository file path").fill("file.txt");
  await page.getByRole("button",{name:"Show blame"}).click();
  await expect(page.getByText("hello",{exact:true})).toBeVisible();
});
