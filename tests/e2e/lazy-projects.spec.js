import {test,expect} from "@playwright/test";

test("project opens before changes and loads history and references on demand",async({page},testInfo)=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.repos",JSON.stringify(["/repos/nt-fe","/repos/nt-be"]));
    localStorage.setItem("branchdesk.settings",JSON.stringify({refreshSeconds:0}));
    window.actions=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="cancel_git_reads")return;
      if(cmd!=="git_request")throw Error(cmd);
      const {path,action}=args,name=path.split("/").pop();
      window.actions.push([name,action]);
      if(name==="nt-fe"&&action==="worktree_status")await new Promise(resolve=>{window.finishStatus=resolve;});
      if(action==="log")return [{hash:"1234567",subject:name+" history",author:"test",date:"today"}];
      if(action==="tag_list"||action==="remote_list")return [];
      if(action==="content")return {original:"old",modified:name};
      return {path,name,branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:["status","status_metadata","worktree_status"].includes(action)?[{path:"file.ts",index:" ",work:"M",conflict:false}]:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByRole("button",{name:"nt-fe"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("nt-fe");
  await expect(page.getByText("Loading local changes…").first()).toBeVisible();
  await expect(page.locator(".task-status")).toContainText("Checking changes");
  await page.screenshot({path:testInfo.outputPath("loading-project.png")});
  await page.getByTitle("Settings").click();
  await page.getByRole("dialog",{name:"Settings"}).getByLabel("Theme").selectOption("light");
  await page.getByRole("dialog",{name:"Settings"}).getByRole("button",{name:"Done"}).click();
  await page.screenshot({path:testInfo.outputPath("loading-project-light.png")});
  expect(await page.evaluate(()=>window.actions.some(([,a])=>["log","tag_list","remote_list"].includes(a)))).toBe(false);
  await page.getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("nt-fe history");
  await page.getByRole("button",{name:"Tags",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.actions.some(([,a])=>a==="tag_list"))).toBe(true);
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByRole("button",{name:"nt-be"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("nt-be");
  await page.evaluate(()=>window.finishStatus());
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("nt-be");
  await page.getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("nt-be history");
});

test("diff becomes available before synchronization metadata",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.repos",JSON.stringify(["/repos/nt-fe"]));
    localStorage.setItem("branchdesk.settings",JSON.stringify({refreshSeconds:0}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="cancel_git_reads")return;
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="status_metadata")await new Promise(resolve=>{window.finishMetadata=resolve;});
      if(args.action==="content")return {original:"old",modified:"ready diff"};
      const state={path:args.path,name:"nt-fe",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
      if(args.action==="worktree_status")return {changes:[{path:"file.ts",index:" ",work:"M",conflict:false}]};
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByRole("button",{name:"nt-fe"}).click();
  await expect(page.locator(".diff-scroll")).toContainText("ready diff");
  await expect(page.locator(".task-status")).toContainText("Checking synchronization");
  await page.evaluate(()=>window.finishMetadata());
});
