import {test,expect} from "@playwright/test";

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[{id:"custom:team",label:"Team",custom:true,
      projects:[{path:"/repos/topic",name:"topic"}]}],activeGroup:"custom:team",activePath:"/repos/topic"}));
    localStorage.setItem("branchdesk.settings",JSON.stringify({refreshSeconds:0}));
    window.pushCalls=[];window.rejectPush=false;
    const hash="a".repeat(40),remoteHead="b".repeat(40);
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      const {action,arg,value}=args;window.pushCalls.push({action,arg,value});
      if(action==="push_review_preview"){
        const target=JSON.parse(value);
        if(target.destination==="bad")throw Error("Destination unavailable");
        return {branch:arg||"topic",head:hash,remotes:["origin","backup"],remote:target.remote||"origin",
          destination:target.destination||"topic",remoteHead,token:"fixture",hasUpstream:true,forceAllowed:true,
          commits:[{hash,subject:"Fix login",author:"Ada",date:"today"}]};
      }
      if(action==="push_review_files"||action==="revision_files")return {base:remoteHead,target:hash,files:[{path:"src/login.ts",status:"M"}]};
      if(action==="revision_content")return {original:"old code",modified:"new code"};
      if(action==="push_review_execute"){if(window.rejectPush)throw Error("Remote changed");return true;}
      if(action==="log"||action==="log_page")return [];
      return {path:args.path,name:"topic",branch:"topic",branches:["topic"],remotes:["origin","backup"],changes:[],
        syncStatus:{state:"tracking",upstream:"origin/topic",ahead:1,behind:0}};
    }};
  });
  await page.goto("/");
});

test("review commits and files, retarget, and confirm force separately",async({page})=>{
  await page.getByRole("button",{name:/^Push/}).first().click();
  const dialog=page.getByRole("dialog",{name:"Push commits"});
  await expect(dialog.getByText("Fix login")).toBeVisible();
  await dialog.getByText("src/login.ts").click();
  await expect(dialog.getByText("new code")).toBeVisible();
  await dialog.getByRole("combobox",{name:"Remote",exact:true}).selectOption("backup");
  await expect(dialog.getByRole("button",{name:"Push",exact:true})).toBeDisabled();
  await dialog.getByRole("button",{name:"Review target"}).click();
  await expect(dialog.getByText("Fix login")).toBeVisible();
  await dialog.getByRole("button",{name:"Push options"}).click();
  await dialog.getByRole("menuitem",{name:"Force Push"}).click();
  await expect(dialog.getByRole("alert")).toContainText("Force push may replace");
  expect(await page.evaluate(()=>window.pushCalls.filter(c=>c.action==="push_review_execute").length)).toBe(0);
  await dialog.getByRole("button",{name:"Confirm force push"}).click();
  await expect(dialog).toHaveCount(0);
  const push=await page.evaluate(()=>window.pushCalls.find(c=>c.action==="push_review_execute"));
  expect(JSON.parse(push.value)).toMatchObject({remote:"backup",destination:"topic",force:true,remoteHead:"b".repeat(40)});
});

test("failed push requires a fresh review and cancel never pushes",async({page})=>{
  await page.getByRole("button",{name:/^Push/}).first().click();
  const dialog=page.getByRole("dialog",{name:"Push commits"});
  await expect(dialog.getByText("Fix login")).toBeVisible();
  await page.evaluate(()=>window.rejectPush=true);
  await dialog.getByRole("button",{name:"Push",exact:true}).click();
  await expect(dialog.getByRole("alert")).toContainText("Remote changed");
  await expect(dialog.getByRole("button",{name:"Push",exact:true})).toBeDisabled();
  await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(()=>window.pushCalls.filter(c=>c.action==="push_review_execute").length)).toBe(1);
});
