import {test,expect} from "@playwright/test";

test("large split and inline views mount only nearby rows (mock IPC)",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/large";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content"){
        const lines=Array.from({length:50000},(_,i)=>"line "+i);
        const original=lines.join("\n");
        lines[10]="first";
        lines[49990]="last";
        return {original,modified:lines.join("\n")};
      }
      return {path,name:"large",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:[{path:"large.txt",index:" ",work:"M",conflict:false}],aheadBehind:"0\\t0"};
    }};
  });
  await page.goto("/");
  for(const [mode,selector] of [["Split",".diff-row"],["Inline",".unified-line"]]){
    await page.getByRole("button",{name:mode,exact:true}).click();
    const scroll=page.locator(".diff-scroll");
    await expect(scroll).toContainText("first");
    expect(await page.locator(selector).count()).toBeLessThan(200);
    await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);
    await expect(scroll).toContainText("last");
    await expect(scroll).toContainText("line 49999");
    expect(await page.locator(selector).count()).toBeLessThan(200);
  }
});

test("dense diff reports uncertainty in split and inline views",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/dense";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content")return {original:"old\nshared\n".repeat(500),modified:"new\nshared\n".repeat(500)};
      if(args.action==="partial_diff")return {patch:""};
      return {path,name:"dense",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:[{path:"dense.txt",index:" ",work:"M",conflict:false}]};
    }};
  });
  await page.goto("/");
  for(const mode of ["Split","Inline"]){
    await page.getByRole("button",{name:mode,exact:true}).click();
    await expect(page.locator(".diff-scroll")).toContainText("Partial diff");
    await expect(page.locator(".diff-row,.unified-line")).toHaveCount(0);
  }
  await page.getByText("Select lines",{exact:true}).click();
  await expect(page.getByText("No selectable text hunks.")).toBeVisible();
});
