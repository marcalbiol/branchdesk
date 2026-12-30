import {test, expect} from "@playwright/test";

test("repository tools navigate and guard mutations",async({page})=>{
  await page.addInitScript(()=>{
    window.calls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repo";
      if(cmd!=="git_request")return;
      window.calls.push(args);
      switch(args.action){
        case "log":return [];
        case "worktree_list":return [{path:"/repo",branch:"main",locked:false}];
        case "reflog":return [{reference:"HEAD@{0}",hash:"a".repeat(40),message:"commit: initial"}];
        case "tag_list":return [{name:"v1",hash:"a".repeat(40)}];
        case "blame":return [{hash:"a".repeat(40),author:"Alice",line:1,text:"hello"}];
        case "tag_delete":case "recover_branch":return true;
        default:return {path:"/repo",name:"repo",branch:"main",branches:["main","feature"],remotes:[],changes:[]};
      }
    }};
  });
  await page.goto("/");
  await page.locator(".repo-picker").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".repo-text b")).toHaveText("repo");
  const toolbar=page.getByRole("navigation",{name:"Git actions"});
  await toolbar.getByRole("button",{name:"Add remote",exact:true}).click();
  const connect=page.getByRole("dialog",{name:"Connect repository"});
  await expect(connect.getByLabel("Remote name")).toHaveValue("origin");
  await connect.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:"Repository tools"}).click();
  await expect(page.getByText("/repo",{exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Reflog"}).click();
  await page.getByRole("button",{name:"Recover as branch"}).click();
  await page.getByPlaceholder("New branch name").fill("recovered");
  await page.getByRole("button",{name:"Confirm"}).click();
  await expect.poll(()=>page.evaluate(()=>window.calls.some(c=>c.action==="recover_branch"))).toBe(true);
  await page.getByRole("tab",{name:"Tags"}).click();
  await page.getByRole("button",{name:"Delete",exact:true}).click();
  await page.getByRole("button",{name:"Cancel"}).click();
  expect(await page.evaluate(()=>window.calls.some(c=>c.action==="tag_delete"))).toBe(false);
  await page.getByRole("tab",{name:"Blame"}).click();
  await page.getByPlaceholder("Repository file path").fill("file.txt");
  await page.getByRole("button",{name:"Show blame"}).click();
  await expect(page.getByText("hello",{exact:true})).toBeVisible();
});

test("Git remotes are managed from repository tools",async({page})=>{
  await page.addInitScript(()=>{
    let remotes=[{name:"origin",url:"https://user:secret@github.com/team/repo.git"}];
    window.calls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repo";
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      window.calls.push(args.action);
      if(args.action==="remote_set_url"){remotes=remotes.map(r=>r.name===args.arg?{...r,url:args.value}:r);return true;}
      if(args.action==="remote_remove"){remotes=remotes.filter(r=>r.name!==args.arg);return true;}
      if(["log","tag_list","remote_list","worktree_list"].includes(args.action))return [];
      return {path:"/repo",name:"repo",branch:"main",branches:["main"],remotes:remotes.map(r=>r.name),remoteDetails:remotes,changes:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".repo-picker").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".repo-text b")).toHaveText("repo");
  const toolbar=page.getByRole("navigation",{name:"Git actions"});
  await expect(toolbar.getByRole("button",{name:"Remotes",exact:true})).toBeVisible();
  await toolbar.getByRole("button",{name:"Remotes",exact:true}).click();
  await expect(page.getByText("origin",{exact:true})).toBeVisible();
  await expect(page.locator(".remote-card")).not.toContainText("secret");
  await page.getByRole("button",{name:"Edit fetch URL"}).click();
  await page.getByLabel("New fetch URL").fill("https://gitlab.com/team/repo.git");
  await page.getByRole("button",{name:"Save URL"}).click();
  await expect(page.getByRole("dialog",{name:"Edit fetch URL"})).toHaveCount(0);
  await expect(page.locator(".workspace-identity strong")).toHaveText("team");
  await page.getByRole("button",{name:"Remove",exact:true}).click();
  await page.getByRole("dialog",{name:"Remove remote"}).getByRole("button",{name:"Cancel"}).click();
  expect(await page.evaluate(()=>window.calls.includes("remote_remove"))).toBe(false);
  await page.getByRole("button",{name:"Remove",exact:true}).click();
  await page.getByRole("dialog",{name:"Remove remote"}).getByRole("button",{name:"Remove remote"}).click();
  await expect(page.getByText("No Git remotes configured for this repository.")).toBeVisible();
  await expect(toolbar.getByRole("button",{name:"Add remote",exact:true})).toBeVisible();
  await expect(page.locator(".workspace-identity strong")).toHaveText("Local repositories");
  await toolbar.getByRole("button",{name:"Add remote",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Connect repository"}).getByRole("button",{name:"Add remote",exact:true}).last()).toBeVisible();
});
