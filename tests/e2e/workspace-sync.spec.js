import {test,expect} from "@playwright/test";

test("workspace sync requires pull confirmation and retries individual failures",async({page})=>{
  await page.setViewportSize({width:800,height:650});
  await page.addInitScript(()=>{
    const paths=["/repos/alpha","/repos/beta"];
    const projects=paths.map(path=>({path,name:path.split("/").at(-1)}));
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[{
      id:"custom:team",label:"Team",custom:true,color:"teal",projects
    }],activeGroup:"custom:team",activePath:paths[0]}));
    localStorage.setItem("branchdesk.settings",JSON.stringify({refreshSeconds:0}));
    window.syncCalls=[];
    let failed=false;
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="fetch") {
        window.syncCalls.push([args.action,args.path]);
        if(args.path===paths[1]&&!failed){failed=true;throw Error("offline");}
        return true;
      }
      if(args.action==="workspace_pull") {
        window.syncCalls.push([args.action,args.path]);
        return {state:"skipped",reason:"Working tree is dirty"};
      }
      if(args.action==="log")return [];
      if(args.action==="content")return {original:"",modified:""};
      return {path:args.path,name:args.path.split("/").at(-1),branch:"main",branches:["main"],
        changes:[],remotes:[],remoteDetails:[],syncStatus:{state:"no_upstream"}};
    }};
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Manage workspaces"}).click();
  const dialog=page.getByRole("dialog",{name:"Manage workspaces"});
  await dialog.getByRole("button",{name:"Fetch selected"}).click();
  await expect(dialog.getByText("Fetch · failed · Error: offline")).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Done"})).toBeInViewport({ratio:1});
  await expect(dialog.getByRole("button",{name:"Open workspace"})).toBeInViewport({ratio:1});
  await dialog.getByRole("button",{name:"Retry"}).click();
  await expect(dialog.getByText("Fetch · completed")).toHaveCount(2);
  await dialog.getByRole("checkbox",{name:"Select alpha for sync"}).uncheck();
  await dialog.getByRole("button",{name:"Pull selected"}).click();
  expect(await page.evaluate(()=>window.syncCalls.filter(([action])=>action==="workspace_pull").length)).toBe(0);
  await dialog.getByRole("button",{name:"Confirm pull"}).click();
  await expect(dialog.getByText("Pull · skipped · Working tree is dirty")).toBeVisible();
  expect(await page.evaluate(()=>window.syncCalls.filter(([action])=>action==="workspace_pull"))).toEqual([["workspace_pull","/repos/beta"]]);
});
