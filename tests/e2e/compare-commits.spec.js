import {test,expect} from "@playwright/test";

test("select two revisions, swap comparison and return to history",async({page})=>{
  await page.addInitScript(()=>{
    const repo={path:"/repos/compare",name:"compare",branch:"main",branches:["main"],remotes:[],changes:[]};
    const commits=[{hash:"new",parents:"old",subject:"New change",author:"A",date:"2026-01-01"},
      {hash:"old",parents:"",subject:"Old change",author:"B",date:"2025-01-01"}];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return repo.path;
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return commits;
      if(args.action==="revision_files")return {base:args.value,target:args.arg,files:[{path:"new.txt",oldPath:"old.txt",status:"R100"}]};
      if(args.action==="revision_content")return {original:"before",modified:"after"};
      return repo;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  const first=page.getByRole("button",{name:/New change/});
  const second=page.getByRole("button",{name:/Old change/});
  await first.click();await second.click({modifiers:["Shift"]});
  await expect(first).toHaveAttribute("aria-pressed","true");
  await expect(second).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Compare versions"}).click();
  const dialog=page.getByRole("dialog",{name:"Compare versions"});
  await expect(dialog).toContainText("old.txt → new.txt");
  await dialog.getByRole("button",{name:"Swap revisions"}).click();
  await dialog.getByRole("button",{name:"Back to history"}).click();
  await expect(second).toHaveAttribute("aria-pressed","true");
});
