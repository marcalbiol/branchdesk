import {test, expect} from "@playwright/test";

test("settings persist and affect the workspace",async({page})=>{
  await page.goto("/");
  await page.getByTitle("Settings").click();
  const dialog=page.getByRole("dialog",{name:"Settings"});
  await dialog.getByLabel("Theme").selectOption("light");
  await dialog.getByLabel("Interface density").selectOption("compact");
  await dialog.getByLabel("Default diff view").selectOption("inline");
  await dialog.getByLabel("Refresh interval").selectOption("0");
  await dialog.getByRole("button",{name:"Done"}).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-theme","light");
  await page.reload();
  await expect(page.locator(".app-shell")).toHaveClass(/density-compact/);
  await expect(page.locator(".unified")).toBeVisible();
  await page.getByTitle("Settings").click();
  await page.getByRole("button",{name:"Restore defaults"}).click();
  await expect(page.getByLabel("Theme")).toHaveValue("dark");
});

test("header selector shows recent projects and groups and restores per-project drafts",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"dropdown",refreshSeconds:0}));
    const paths=["/repos/alpha","/repos/beta","/repos/gamma"];
    const projects=Object.fromEntries(paths.map((path,i)=>[path,{
      path,name:path.split("/").pop(),branch:"main",branches:["main"],remotes:["origin"],
      remoteDetails:[{name:"origin",url:`https://${i===2?"gitlab.com":"github.com"}/team/${path.split("/").pop()}.git`}],
      changes:[{path:"file.ts",index:" ",work:"M",conflict:false}],aheadBehind:"0\\t0"
    }]));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return paths.shift();
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"old",modified:"new"};
        return projects[args.path];
      }
      throw Error("Unexpected command "+cmd);
    }};
  });
  await page.goto("/");
  async function openNext(){
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
  }
  await openNext();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await page.getByLabel("Commit message").fill("alpha draft");
  await openNext();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
  await expect(page.getByRole("navigation",{name:"Workspaces"})).toHaveCount(0);
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: team");
  await page.locator(".project-select-trigger").click();
  const selector=page.getByRole("region",{name:"Project selector"});
  const recent=selector.getByRole("region",{name:"Recent projects"});
  await expect(recent.getByRole("button").first()).toContainText("beta");
  await recent.getByRole("button",{name:/alpha/}).click();
  await expect(page.getByLabel("Commit message")).toHaveValue("alpha draft");
  await openNext();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("gamma");
  await expect(page.getByRole("navigation",{name:"Workspaces"})).toHaveCount(0);
  const trigger=page.getByRole("button",{name:/Switch project/});
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(recent.getByRole("button").first()).toContainText("gamma");
  await expect(selector.getByRole("region").first()).toHaveAccessibleName("Recent projects");
  await page.keyboard.press("ArrowDown");
  await expect(recent.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await selector.getByRole("region",{name:"github.com/team"}).getByRole("button",{name:"alpha main",exact:true}).click();
  await expect(page.getByLabel("Commit message")).toHaveValue("alpha draft");
});

test("clone and add a remote through the connection dialog",async({page})=>{
  await page.addInitScript(()=>{
    const remotes=[{name:"origin",url:"https://github.com/team/new.git"}];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repos";
      if(cmd==="clone_repository"){
        if(args.name!=="new")throw Error("Unexpected clone name");
        return "/repos/new";
      }
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="remote_add"){remotes.push({name:args.arg,url:args.value});return true;}
        if(args.action==="content")return {original:"",modified:""};
        return {path:"/repos/new",name:"new",branch:"main",branches:["main"],remotes:remotes.map(r=>r.name),
          remoteDetails:[...remotes],changes:[],aheadBehind:""};
      }
      throw Error("Unexpected command "+cmd);
    }};
  });
  await page.goto("/");
  await page.getByRole("button",{name:/Switch project/}).click();
  await page.getByRole("button",{name:"Connect project…",exact:true}).click();
  await page.getByLabel("Repository URL").fill("https://github.com/team/new.git");
  await expect(page.getByLabel("Folder name")).toHaveValue("new");
  await page.getByRole("button",{name:"Choose folder and clone"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("new");
  await page.getByRole("button",{name:/Switch project/}).click();
  await page.getByRole("button",{name:"Connect project…",exact:true}).click();
  await page.getByRole("button",{name:"Add remote",exact:true}).click();
  await page.getByLabel("Repository URL").fill("https://gitlab.com/team/new.git");
  await page.getByLabel("Remote name").fill("upstream");
  await page.locator(".settings-dialog").getByRole("button",{name:"Add remote",exact:true}).last().click();
  await page.getByRole("button",{name:/Switch project/}).click();
  await expect(page.getByRole("region",{name:"gitlab.com/team"})).toBeVisible();
});

test("failed clone exposes a redacted error and copyable operation logs",async({page})=>{
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={invoke:async(cmd)=>{
      if(cmd==="plugin:dialog|open")return "/repos";
      if(cmd==="clone_repository")throw "fatal: https://user:secret@github.com/team/new.git not found";
      throw Error("Unexpected command "+cmd);
    }};
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copiedLogs=text;}}});
  });
  await page.goto("/");
  await page.getByRole("button",{name:/Switch project/}).click();
  await page.getByRole("button",{name:"Connect project…",exact:true}).click();
  await page.getByLabel("Repository URL").fill("https://github.com/team/new.git");
  await page.getByRole("button",{name:"Choose folder and clone"}).click();
  await expect(page.getByRole("alert")).toContainText("not found");
  await expect(page.getByRole("alert")).not.toContainText("secret");
  await page.getByRole("button",{name:"View operation logs"}).click();
  const output=page.getByLabel("Operation log output");
  await expect(output).toHaveValue(/ERROR clone[\s\S]*not found/);
  await page.getByRole("button",{name:"Copy logs"}).click();
  await expect(page.getByText("Logs copied")).toBeVisible();
  expect(await page.evaluate(()=>window.copiedLogs)).not.toContain("secret");
  await page.getByRole("button",{name:"Clear logs"}).click();
  await expect(output).toHaveValue("");
});

test("disconnect projects without deleting repositories and restore their registration",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"dropdown",refreshSeconds:0}));
    const paths=["/repos/alpha","/repos/beta","/repos/alpha"];
    window.gitActions=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return paths.shift();
      if(cmd==="git_request"){
        window.gitActions.push(args.action);
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"old",modified:"new"};
        const name=args.path.split("/").pop();
        return {path:args.path,name,branch:"main",branches:["main"],remotes:["origin"],
          remoteDetails:[{name:"origin",url:"https://github.com/team/"+name+".git"}],
          changes:[{path:"file.ts",index:" ",work:"M",conflict:false}],aheadBehind:"0 0"};
      }
      throw Error("Unexpected command "+cmd);
    }};
  });
  await page.goto("/");
  async function connect(){
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
  }
  await connect();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await connect();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
  await page.locator(".project-select-trigger").click();
  await page.getByRole("button",{name:"Remove project alpha"}).click();
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.locator(".project-select-trigger").click();
  await expect(page.getByRole("button",{name:"Remove project alpha"})).toBeVisible();
  await page.getByRole("button",{name:"Remove project alpha"}).click();
  await page.getByRole("dialog",{name:"Remove project"}).getByRole("button",{name:"Remove project"}).click();
  await expect(page.getByRole("button",{name:"Remove project alpha"})).toHaveCount(0);
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("branchdesk.workspace"))).not.toContain("/repos/alpha");
  await page.locator(".project-select-trigger").click();
  await page.getByRole("button",{name:"Remove project beta"}).click();
  await page.getByRole("dialog",{name:"Remove project"}).getByRole("button",{name:"Remove project"}).click();
  await expect(page.getByRole("heading",{name:"Welcome to Branchdesk"})).toBeVisible();
  await expect(page.locator(".project-section")).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem("branchdesk.workspace"))).not.toContain("/repos/beta");
  expect(await page.evaluate(()=>window.gitActions.every(a=>["open","open_light","status","status_metadata","worktree_status","log","content","tag_list","remote_list"].includes(a)))).toBe(true);
  await page.getByRole("button",{name:"Open repository"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await page.locator(".project-select-trigger").click();
  await expect(page.getByRole("button",{name:"Remove project alpha"})).toBeVisible();
});
