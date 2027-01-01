import {test,expect} from "@playwright/test";

test("closing workspace management returns focus to its keyboard trigger",async({page})=>{
  await page.goto("/");
  const trigger=page.getByRole("button",{name:"Manage workspaces"});
  const dialog=page.getByRole("dialog",{name:"Manage workspaces"});
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await dialog.getByRole("button",{name:"Done"}).click();
  await expect(trigger).toBeFocused();
});

test("custom workspaces span hosts and restore worktree-specific drafts and selections",async({page})=>{
  const paths=["/trees/first/project","/trees/second/project","/trees/other/gamma"];
  await page.addInitScript(paths=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"tabs",refreshSeconds:0}));
    const hosts=["github.com","bitbucket.org","forgejo.local"];
    const branches=["main","topic","release"];
    const queue=[...paths];
    window.gitActions=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return queue.shift();
      if(cmd!=="git_request")throw Error("Unexpected command "+cmd);
      window.gitActions.push(args.action);
      if(args.action==="log")return [];
      if(args.action==="content")return {original:"old",modified:args.path};
      const index=paths.indexOf(args.path);
      if(!["open","open_light","status","status_metadata","worktree_status"].includes(args.action)||index<0)throw Error("Unexpected Git read "+args.action);
      const branch=branches[index],name=args.path.split("/").at(-1);
      return {path:args.path,name,branch,branches:[branch],remoteDetails:[{name:"origin",url:`https://${hosts[index]}/team/${name}.git`}],
        remotes:["origin"],syncStatus:{state:"tracking",upstream:`refs/remotes/origin/${branch}`,ahead:0,behind:0},
        inProgress:index===0?"merge":"",changes:[{path:"file.ts",index:" ",work:"M",conflict:false}]};
    }};
  },paths);
  await page.goto("/");
  for(const [index,branch] of ["main","topic","release"].entries()){
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
    await expect(page.getByRole("button",{name:"Browse current branch"})).toHaveText(branch);
    if(index<2)await page.getByLabel("Commit message").fill(`${branch} draft`);
  }
  const manage=page.getByRole("button",{name:"Manage workspaces"});
  const dialog=page.getByRole("dialog",{name:"Manage workspaces"});
  const switcher=page.getByRole("button",{name:/Switch project/});
  const selector=page.getByRole("region",{name:"Project selector"});
  async function switchProject(group,branch){
    await switcher.click();
    await selector.getByRole("region",{name:group,exact:true}).getByRole("button",{name:new RegExp(branch)}).click();
  }
  async function create(name,members,favorite=false){
    await dialog.getByRole("button",{name:"New workspace"}).click();
    await dialog.getByLabel("Workspace name").fill(name);
    await dialog.getByLabel("Color").selectOption("teal");
    if(favorite)await dialog.getByLabel("Favorite workspace").check();
    for(const path of members)await dialog.getByRole("checkbox",{name:path,exact:true}).check();
    await dialog.getByRole("button",{name:"Save workspace"}).click();
  }
  const actionCount=await page.evaluate(()=>window.gitActions.length);
  await manage.click();
  await create("Work",paths,true);
  await expect(dialog.getByText("origin/main",{exact:true})).toBeVisible();
  await expect(dialog.getByText("Merge in progress",{exact:true})).toBeVisible();
  await expect(dialog.getByText("Last checked",{exact:false})).toHaveCount(3);
  await create("Client",paths.slice(0,2));
  expect(await page.evaluate(()=>window.gitActions.length)).toBe(actionCount);
  await dialog.getByRole("button",{name:"Open workspace"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: Client");
  await expect(page.getByLabel("Commit message")).toHaveValue("main draft");
  const projectTabs=page.getByRole("navigation",{name:"Projects"});
  await projectTabs.getByRole("button",{name:/topic/}).click();
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
  await expect(page.getByRole("navigation",{name:"Workspaces"})).toHaveCount(0);
  const openCount=await page.evaluate(()=>window.gitActions.filter(action=>action==="open").length);
  await switchProject("Work","topic");
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: Work");
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
  expect(await page.evaluate(()=>window.gitActions.filter(action=>action==="open").length)).toBe(openCount);
  await projectTabs.getByRole("button",{name:/main/}).click();
  await expect(page.getByLabel("Commit message")).toHaveValue("main draft");
  await switchProject("Client","topic");
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("branchdesk.workspace")).activePath)).toBe(paths[1]);
  await page.reload();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: Client");
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
  await switchProject("Work","main");
  await expect(page.getByLabel("Commit message")).toHaveValue("main draft");
  await manage.click();
  await dialog.getByRole("button",{name:"Edit workspace"}).click();
  await dialog.getByLabel("Workspace name").fill("Team");
  await dialog.getByRole("checkbox",{name:paths[0],exact:true}).uncheck();
  await dialog.getByRole("button",{name:"Save workspace"}).click();
  await dialog.getByRole("button",{name:"Done"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: team");
  await switchProject("Client","topic");
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
});
