import {test,expect} from "@playwright/test";

test("navigate changes, files and commits and restore revision selection",async({page})=>{
  await page.addInitScript(()=>{
    const lines=Array.from({length:200},(_,i)=>"line "+i);
    const modified=[...lines];modified[20]="first change";modified[160]="second change";
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/fixture";
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return ["aaa1111","bbb2222"].map(hash=>({hash,subject:hash,author:"test",date:"today"}));
      if(args.action==="revision_files")return {target:args.arg,base:"",files:["one.txt","two.txt"].map(path=>({path,status:"M"}))};
      if(args.action==="content"||args.action==="revision_content")return {original:lines.join("\n"),modified:modified.join("\n")};
      return {path:"/fixture",name:"fixture",branch:"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:["one.txt","two.txt"].map(path=>({path,index:" ",work:"M",conflict:false}))};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.getByLabel("Change navigation")).toBeVisible();
  await page.getByRole("button",{name:"Next change"}).click();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(page.getByLabel("Change navigation")).toContainText("Change 2 / 2");
  await page.keyboard.press("Alt+PageDown");
  await expect(page.locator(".diff-file")).toContainText("two.txt");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.getByLabel("Commit navigation")).toContainText("Commit 1 / 2");
  await page.getByRole("button",{name:"Next file"}).click();
  await expect(page.getByLabel("File navigation")).toContainText("File 2 / 2");
  await page.getByRole("button",{name:"Next commit"}).click();
  await expect(page.getByLabel("Commit navigation")).toContainText("Commit 2 / 2");
  await page.getByRole("button",{name:"Previous commit"}).click();
  await expect(page.getByLabel("File navigation")).toContainText("File 2 / 2");
  await page.keyboard.press("Alt+Shift+PageDown");
  await expect(page.getByLabel("Commit navigation")).toContainText("Commit 2 / 2");
  await page.setViewportSize({width:520,height:800});
  await page.getByRole("button",{name:"Show Diff",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"File diff"});
  await expect(dialog.locator(".split-diff")).toBeVisible();
  const box=await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x+box.width).toBeLessThanOrEqual(520);
});

test("Git Log restores the picked reference and commit for each worktree",async({page})=>{
  await page.addInitScript(()=>{
    if(!localStorage.getItem("branchdesk.workspace")){
      const projects=["main","review"].map(name=>({name,path:"/trees/"+name}));
      localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[{id:"local",label:"Local repositories",projects}],activeGroup:"local",activePath:projects[0].path}));
    }
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      const name=args.path.split("/").at(-1);
      if(args.action==="log"||args.action==="history_search")return [1,2].map(n=>({hash:`${name}-${n}`,
        subject:`${args.action==="history_search"?"Scoped":"Global"} ${name} ${n}`,author:"Fixture",date:"today"}));
      if(args.action==="tag_list"||args.action==="remote_list")return [];
      if(args.action==="revision_files")return {target:args.arg,files:[]};
      return {path:args.path,name,branch:name,branches:["main","review"],changes:[],remotes:[]};
    }};
  });
  await page.goto("/");
  const project=page.locator(".project-switcher .project-select-trigger");
  const log=page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true});
  const filter=page.getByLabel("Filter commits by branch");
  async function switchTo(name){
    await project.click();
    await page.getByRole("region",{name:"Local repositories",exact:true}).locator(".project-switcher-row > span")
      .filter({hasText:new RegExp(`^${name}$`)}).click();
    await expect(project).toHaveText(name);
  }
  await expect(project).toHaveText("main");
  await log.click();
  await filter.selectOption("refs/heads/main");
  const commit=page.getByRole("button",{name:/Scoped main 2/});
  await commit.click();
  await switchTo("review");
  await log.click();
  await filter.selectOption("refs/heads/review");
  await switchTo("main");
  await expect(filter).toHaveValue("refs/heads/main");
  await expect(commit).toHaveAttribute("aria-pressed","true");
  await expect.poll(()=>page.evaluate(()=>{
    const workspace=JSON.parse(localStorage.getItem("branchdesk.workspace"));
    return workspace.groups.flatMap(group=>group.projects).find(project=>project.path===workspace.activePath)?.context;
  })).toMatchObject({historyReference:"refs/heads/main",historyReferenceCommit:"main-2"});
  await page.reload();
  await expect(filter).toHaveValue("refs/heads/main");
  await expect(commit).toHaveAttribute("aria-pressed","true");
});
