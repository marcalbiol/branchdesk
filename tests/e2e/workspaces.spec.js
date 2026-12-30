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

test("remote tabs group projects and restore per-project drafts",async({page})=>{
  await page.addInitScript(()=>{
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
    await page.locator(".repo-picker").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
  }
  await openNext();
  await expect(page.locator(".repo-picker")).toContainText("alpha");
  await page.getByLabel("Commit message").fill("alpha draft");
  await openNext();
  await expect(page.locator(".repo-picker")).toContainText("beta");
  await expect(page.getByRole("button",{name:/github.com\/team/})).toBeVisible();
  await page.locator(".project-section").getByRole("button",{name:"alpha"}).click();
  await expect(page.getByLabel("Commit message")).toHaveValue("alpha draft");
  await openNext();
  await expect(page.locator(".repo-picker")).toContainText("gamma");
  await page.getByRole("button",{name:/github.com\/team/}).click();
  await expect(page.locator(".repo-picker")).toContainText(/alpha|beta/);
  await expect(page.locator(".project-section .branch-item")).toHaveCount(2);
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
  await page.getByTitle("Connect repository").click();
  await page.getByLabel("Repository URL").fill("https://github.com/team/new.git");
  await expect(page.getByLabel("Folder name")).toHaveValue("new");
  await page.getByRole("button",{name:"Choose folder and clone"}).click();
  await expect(page.locator(".repo-picker")).toContainText("new");
  await page.getByTitle("Connect repository").click();
  await page.getByRole("button",{name:"Add remote",exact:true}).click();
  await page.getByLabel("Repository URL").fill("https://gitlab.com/team/new.git");
  await page.getByLabel("Remote name").fill("upstream");
  await page.locator(".settings-dialog").getByRole("button",{name:"Add remote",exact:true}).last().click();
  await expect(page.getByRole("button",{name:/gitlab.com\/team/})).toBeVisible();
});
