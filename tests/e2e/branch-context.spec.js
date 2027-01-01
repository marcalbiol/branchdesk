import {test,expect} from "@playwright/test";

test("a branch checked out elsewhere opens its worktree without switching",async({page},testInfo)=>{
  await page.addInitScript(()=>{
    const source={path:"/repos/source",name:"source",branch:"topic",branches:["topic","main"],remotes:[],changes:[]};
    const target={...source,path:"/repos/main",name:"main",branch:"main"};
    window.branchCalls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return source.path;
      if(cmd!=="git_request")throw Error(cmd);
      window.branchCalls.push(args);
      if(args.action==="branch_info")return {current:false,checkedOut:true,worktreePath:target.path,remotes:[]};
      if(args.action==="open_worktree_light")return target;
      if(["log","log_page"].includes(args.action))return [];
      if(args.action==="worktree_status")return {changes:[]};
      return args.path===target.path?target:source;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("source");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await expect(page.getByRole("menuitem",{name:"Open existing worktree"})).toBeVisible();
  if(process.env.BRANCHDESK_REVIEW_CHECKOUT==="1"){
    await page.screenshot({path:testInfo.outputPath("checkout-dark.png")});
    await page.keyboard.press("Escape");
    await page.getByTitle("Settings").click();
    await page.getByLabel("Theme").selectOption("light");
    await page.getByRole("button",{name:"Done"}).click();
    await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
    await expect(page.getByRole("menuitem",{name:"Open existing worktree"})).toBeVisible();
    await page.screenshot({path:testInfo.outputPath("checkout-light.png")});
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:520,height:800});
    await page.getByRole("button",{name:"Expand sidebar"}).click();
    await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
    await expect(page.getByRole("menuitem",{name:"Open existing worktree"})).toBeVisible();
    await page.screenshot({path:testInfo.outputPath("checkout-narrow.png")});
    await page.setViewportSize({width:1280,height:800});
    await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  }
  await page.getByRole("menuitem",{name:"Open existing worktree"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("main");
  const calls=await page.evaluate(()=>window.branchCalls);
  expect(calls.find(c=>c.action==="open_worktree_light")).toMatchObject({path:"/repos/source",arg:"/repos/main"});
  expect(calls.some(c=>c.action==="switch")).toBe(false);
});

test("branch context menu supports pointer and keyboard navigation",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const branch=page.locator(".branch-browser").getByRole("button",{name:"main",exact:true});
  await branch.click({button:"right"});
  const menu=page.getByRole("menu",{name:"Branch actions for main"});
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem",{name:"Compare with current"})).toBeEnabled();
  await expect(menu.getByRole("menuitem",{name:"Delete branch",exact:true})).toBeDisabled();
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(branch).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem",{name:"View branch history"}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Branch · main"})).toBeVisible();
  await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem",{name:"Compare with current"}).click();
  await expect(page.getByRole("heading",{name:"Compare branches"})).toBeVisible();
});

test("branch dialogs target the selected branch and retain errors",async({page})=>{
  await page.addInitScript(()=>{
    const state={path:"/repos/test",name:"test",branch:"main",branches:["main","topic"],remotes:["origin"],changes:[]};
    window.branchCalls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      if(cmd!=="git_request")throw Error(cmd);
      const {action,arg,value}=args;
      window.branchCalls.push({action,arg,value});
      if(action==="log"||action==="log_page")return [];
      if(action==="branch_info")return {current:arg==="main",checkedOut:arg==="main",
        upstream:"",remote:"",remotes:["origin"],remoteBranches:["refs/remotes/origin/main"]};
      if(action==="branch_rename")throw Error("Name already exists");
      if(action==="push_review_preview")return {branch:arg,head:"a".repeat(40),remotes:["origin"],remote:"origin",destination:arg,remoteHead:null,token:"test",commits:[],forceAllowed:false};
      if(action==="push_review_files")return {files:[]};
      if(action==="push_review_execute")return true;
      if(action==="branch_create"||action==="branch_push")return true;
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("test");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const topic=page.locator(".branch-browser").getByRole("button",{name:"topic",exact:true});
  await topic.click({button:"right"});
  let menu=page.getByRole("menu",{name:"Branch actions for topic"});
  await expect(menu.getByRole("menuitem",{name:/Publish/})).toBeEnabled();
  await menu.getByRole("menuitem",{name:"Rename branch"}).click();
  let dialog=page.getByRole("dialog",{name:"Rename branch"});
  await dialog.getByLabel("New name").fill("existing");
  await dialog.getByRole("button",{name:"Confirm"}).click();
  await expect(dialog.getByRole("alert")).toContainText("Name already exists");
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await topic.click({button:"right"});
  await menu.getByRole("menuitem",{name:"Create branch from here"}).click();
  dialog=page.getByRole("dialog",{name:"Create branch from here"});
  await dialog.getByLabel("New name").fill("child");
  await dialog.getByRole("button",{name:"Confirm"}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(()=>window.branchCalls.find(c=>c.action==="branch_create")))
    .toMatchObject({arg:"child",value:"topic"});
  await topic.click({button:"right"});
  await menu.getByRole("menuitem",{name:/Publish/}).click();
  dialog=page.getByRole("dialog",{name:"Push commits"});
  await dialog.getByRole("button",{name:"Push",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const push=await page.evaluate(()=>window.branchCalls.find(c=>c.action==="push_review_execute"));
  expect(push.arg).toBe("topic");
  expect(JSON.parse(push.value)).toMatchObject({remote:"origin",destination:"topic",force:false,setUpstream:true});
});
