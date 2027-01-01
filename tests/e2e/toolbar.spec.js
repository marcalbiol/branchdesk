import {test, expect} from "@playwright/test";

test("toolbar offers operations while navigation stays in the sidebar", async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  const sidebar = page.getByRole("navigation", {name:"Workspace navigation"});
  await expect(bar.getByRole("button", {name:"Manage branches"})).toHaveCount(0);
  await expect(bar.getByRole("button", {name:"Browse history"})).toHaveCount(0);
  await sidebar.getByRole("button", {name:"Git log", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Git log"})).toBeVisible();
  const actions=page.getByRole("group",{name:"Branch actions"});
  await expect(actions.getByRole("button",{name:"Create branch"})).toBeEnabled();
  await expect(actions.getByRole("button",{name:"Interactive rebase"})).toBeVisible();
  await expect(bar.getByRole("button", {name:"New branch"})).toHaveCount(0);
  await actions.getByRole("button",{name:"Create branch"}).click();
  const createBranch=page.getByRole("dialog",{name:"Create branch"});
  await expect(createBranch.getByLabel("Branch name")).toBeFocused();
  await createBranch.getByRole("button",{name:"Cancel"}).click();
  await bar.getByRole("button", {name:"Commit", exact:true}).click();
  await expect(page.getByLabel("Commit message")).toBeFocused();
  await expect(bar.getByRole("button", {name:"Stage all changes"})).toBeDisabled();
  await page.getByRole("button", {name:/^Unstaged/}).click();
  await page.getByTitle("Edit and resolve conflict").click();
  await page.getByRole("button", {name:"Accept yours"}).click();
  await page.getByRole("button", {name:"Apply and mark resolved"}).click();
  await bar.getByRole("button", {name:"Stage all changes"}).click();
  await expect(page.getByRole("button", {name:/^Staged/})).toContainText(/[1-9]/);
  await bar.getByRole("button", {name:"Unstage all"}).click();
  await expect(page.getByRole("button", {name:/^Staged/})).toContainText("0");
});

test("stash and comparison open the requested workflow", async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  await bar.getByLabel("More Git actions").click();
  const compare = bar.getByLabel("Compare branch");
  const option = await compare.locator("option").nth(1).getAttribute("value");
  await compare.selectOption(option);
  await expect(page.getByRole("heading", {name:"Compare branches"})).toBeVisible();
  // Resolve the example conflict before offering to stash the remaining changes.
  await bar.getByLabel("More Git actions").click();
  await bar.getByRole("button", {name:/Resolve conflict/}).click();
  await page.getByRole("button", {name:"Accept yours"}).click();
  await page.getByRole("button", {name:"Apply and mark resolved"}).click();
  await bar.getByLabel("More Git actions").click();
  await bar.getByRole("button", {name:/^Stash changes/}).click();
  await expect(page.getByRole("dialog")).toContainText("Create stash");
  await page.getByRole("button", {name:"Cancel"}).click();
});

test("narrow toolbar keeps actions available in More", async ({page}) => {
  await page.setViewportSize({width:520, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  await expect(bar.getByRole("button", {name:"New branch"})).toHaveCount(0);
  await bar.getByLabel("More Git actions").click();
  await bar.getByRole("button", {name:/New branch/}).click();
  await expect(page.getByRole("dialog",{name:"Create branch"}).getByLabel("Branch name")).toBeFocused();
});

test("More stays above project navigation and panels at different widths",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"tabs"}));
    const repo={path:"/repos/test",name:"test",branch:"main",branches:["main","feature"],
      remotes:["origin"],remoteDetails:[{name:"origin",url:"https://github.com/team/test.git"}],
      changes:[],aheadBehind:"2\t3"};
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return repo.path;
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"",modified:""};
        return repo;
      }
      throw Error(cmd);
    }};
  });
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  const bar=page.getByRole("navigation",{name:"Git actions"});
  await expect(bar.getByRole("button",{name:"Push, 2 commits pending"})).toBeVisible();
  await expect(bar.getByRole("button",{name:"Pull, 3 commits pending"})).toBeVisible();
  await expect(bar.getByRole("button",{name:"Push, 2 commits pending"})).toHaveAttribute("title",/2 commits pending/);
  await expect(page.getByRole("navigation",{name:"Projects"})).toBeVisible();
  for(const width of [1280,900,520]){
    await page.setViewportSize({width,height:800});
    const more=page.getByLabel("More Git actions");
    await more.click();
    const menu=page.locator(".action-menu");
    await expect(menu).toBeVisible();
    const first=menu.locator("button:not(:disabled)").first();
    await first.scrollIntoViewIfNeeded();
    expect(await first.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    })).toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
});

test("sync status distinguishes a missing upstream from a failed comparison",async({page})=>{
  await page.addInitScript(()=>{
    const repo={path:"/repos/sync",name:"sync",branch:"main",branches:["main"],remotes:[],changes:[],
      syncStatus:{state:"no_upstream"}};
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return repo.path;
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        return {...repo,syncStatus:window.syncError?{state:"error",message:"Upstream unavailable"}:repo.syncStatus};
      }
      throw Error(cmd);
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.getByRole("navigation",{name:"Git actions"})).toContainText("No upstream");
  await page.evaluate(()=>{window.syncError=true;});
  await page.keyboard.press("Control+r");
  await expect(page.getByRole("navigation",{name:"Git actions"})).toContainText("Sync status unavailable");
});
