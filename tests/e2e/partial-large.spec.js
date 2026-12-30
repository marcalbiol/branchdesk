import {test,expect} from "@playwright/test";

test("large patch selection stays bounded and supports keyboard navigation",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/partial-large";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    const patch=["@@ -1,5002 +1,5002 @@","-old","+new",
      ...Array.from({length:5000},(_,i)=>" context "+i),"-last","+LAST"].join("\n");
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content")return {original:"old",modified:"new"};
      if(args.action==="partial_diff")return {patch};
      return {path,name:"large",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:[{path:"large.txt",index:" ",work:"M",conflict:false}]};
    }};
  });
  await page.goto("/");
  await page.getByText("Select lines",{exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Select changed lines"});
  await expect(dialog.locator(".patch-line").first()).toBeVisible();
  expect(await dialog.locator(".patch-window-row").count()).toBeLessThan(100);
  const firstChange=dialog.locator(".patch-line input").nth(1);
  await firstChange.focus();
  await page.keyboard.press("Tab");
  await expect(dialog.locator(".patch-line").filter({hasText:"-last"}).locator("input")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(dialog.getByText("1 lines selected")).toBeVisible();
  await dialog.locator(".patch-scroll").evaluate(el=>el.scrollTop=0);
  await dialog.locator(".hunk-header input").check();
  await expect(dialog.getByText("4 lines selected")).toBeVisible();
  expect(await dialog.locator(".patch-window-row").count()).toBeLessThan(100);
});
