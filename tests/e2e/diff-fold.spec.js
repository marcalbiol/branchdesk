import {test,expect} from "@playwright/test";

test("unchanged context folds and expands in split and inline views",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/folding";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content"){
        const lines=Array.from({length:1000},(_,i)=>"line "+i), original=lines.join("\n");
        lines[10]="first edit";lines[990]="last edit";
        return {original,modified:lines.join("\n")};
      }
      return {path,name:"folding",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:[{path:"file.txt",index:" ",work:"M",conflict:false}]};
    }};
  });
  await page.goto("/");
  for(const mode of ["Split","Inline"]){
    await page.getByRole("button",{name:mode,exact:true}).click();
    const toggle=page.getByRole("button",{name:"Fold unchanged"});
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed","true");
    const folds=page.getByRole("button",{name:/Show \d+ unchanged lines/});
    await expect(folds).toHaveCount(3);
    await expect(page.locator(".diff-scroll")).toContainText("first edit");
    await expect(page.locator(".diff-scroll")).toContainText("last edit");
    await folds.first().click();
    await expect(folds).toHaveCount(2);
    await toggle.click();
    await expect(folds).toHaveCount(0);
  }
});
