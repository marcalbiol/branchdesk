import {test,expect} from "@playwright/test";

test("first parent mode persists per repository and combines with filters",async({page})=>{
  await page.addInitScript(()=>{
    const repo={path:"/repos/first",name:"first",branch:"main",branches:["main"],remotes:[],changes:[]};
    window.searches=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return repo.path;
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [{hash:"a",subject:"Merge",parents:"b c",author:"A",date:"2026-01-01"}];
      if(args.action==="history_search"){
        const f=JSON.parse(args.arg);window.searches.push(f);
        return [{hash:"a",subject:"Merge",parents:"b c",author:"A",date:"2026-01-01"}];
      }
      if(args.action==="revision_files")return {base:"",target:args.arg,files:[]};
      return repo;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  const toggle=page.getByRole("button",{name:"First parent"});
  await toggle.click();await expect(toggle).toHaveAttribute("aria-pressed","true");
  await page.getByLabel("Filter commits by path").fill("docs");
  await expect.poll(()=>page.evaluate(()=>window.searches.at(-1))).toMatchObject({reference:"HEAD",firstParent:true,path:"docs"});
  await page.reload();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(toggle).toHaveAttribute("aria-pressed","true");
});
