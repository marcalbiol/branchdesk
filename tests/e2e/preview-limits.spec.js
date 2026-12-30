import {test,expect} from "@playwright/test";

test("large and binary files show preview limits",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/preview-limits";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content")return args.arg==="large.txt"?
        {original:"",modified:"",tooLarge:true}:{original:"",modified:"",binary:true};
      return {path,name:"limits",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:[{path:"large.txt",index:" ",work:"M"},{path:"binary.dat",index:" ",work:"M"}]};
    }};
  });
  await page.goto("/");
  await expect(page.getByRole("status").filter({hasText:"2 MiB preview limit"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Select lines"})).toHaveCount(0);
  await page.locator(".file-row").filter({hasText:"binary.dat"}).click();
  await expect(page.getByRole("status").filter({hasText:"Binary file"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Select lines"})).toHaveCount(0);
});
