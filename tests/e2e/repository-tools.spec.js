import {test, expect} from "@playwright/test";

test("worktree navigation distinguishes paths and rejects stale opens",async({page})=>{
  await page.addInitScript(()=>{
    const repo={path:"/main/checkout",name:"checkout",branch:"main",branches:["main","topic"],remotes:[],changes:[]};
    window.worktreeCalls=[];
    window.cancelledWorktreeReads=[];
    window.delayLinkedOpen=true;
    window.currentWorktreeBranch=repo.branch;
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return repo.path;
      if(cmd==="cancel_git_reads"){window.cancelledWorktreeReads.push(...args.requestIds);return;}
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      window.worktreeCalls.push(args);
      if(args.action==="log")return [];
      if(args.action==="status"&&args.path===repo.path)return {...repo,branch:window.currentWorktreeBranch};
      if(args.action==="worktree_status")return {changes:[]};
      if(args.action==="status_metadata")return {...repo,path:args.path,branch:args.path===repo.path?window.currentWorktreeBranch:"topic"};
      if(args.action==="worktree_list")return [
        {path:repo.path,branch:"main",head:"123456789abc",current:true},
        {path:"/linked/checkout",branch:"topic",locked:true},
        {path:"/detached/checkout",branch:"",head:"abcdef123456"},
        {path:"/missing/checkout",branch:"gone",missing:true,prunable:true},
        {path:"/bare/checkout",bare:true}
      ];
      if(["open_worktree","open_worktree_light"].includes(args.action)){
        if(args.arg==="/detached/checkout")throw Error("Worktree path no longer belongs to this repository.");
        if(args.arg==="/linked/checkout"&&args.path===repo.path){
          if(window.delayLinkedOpen){
            window.delayLinkedOpen=false;
            await new Promise(resolve=>{window.releaseWorktree=resolve;});
          }
          return {...repo,path:args.arg,branch:"topic"};
        }
        throw Error("Unexpected worktree");
      }
      if(["open","open_light"].includes(args.action)&&args.path===repo.path)return repo;
      throw Error("Unexpected Git action "+args.action);
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.getByRole("button",{name:"Browse current branch"})).toHaveText("main");
  await page.getByRole("button",{name:"Repository tools"}).click();
  const list=page.getByRole("list",{name:"Worktrees",exact:true});
  const row=path=>list.getByRole("listitem").filter({has:page.getByText(path,{exact:true})});
  const open=path=>row(path).getByRole("button",{name:"Open "+path,exact:true});
  await expect(row("/main/checkout")).toContainText("Current");
  await expect(open("/main/checkout")).toBeDisabled();
  await expect(row("/linked/checkout")).toContainText("topic");
  await expect(row("/linked/checkout")).toContainText("Locked");
  await expect(row("/detached/checkout")).toContainText("Detached HEAD");
  await expect(row("/detached/checkout")).toContainText("abcdef12");
  await expect(row("/missing/checkout")).toContainText("Missing");
  await expect(row("/missing/checkout")).toContainText("Prunable");
  await expect(open("/missing/checkout")).toBeDisabled();
  await expect(row("/bare/checkout")).toContainText("Bare");
  await expect(open("/bare/checkout")).toBeDisabled();
  await page.evaluate(()=>{window.currentWorktreeBranch="externally-changed";});
  await page.keyboard.press("Control+r");
  await expect(page.getByRole("button",{name:"Browse current branch"})).toHaveText("externally-changed");
  await expect(row("/main/checkout").getByText("externally-changed",{exact:true})).toBeVisible();
  await page.evaluate(()=>{window.currentWorktreeBranch="";});
  await page.keyboard.press("Control+r");
  await expect(row("/main/checkout").getByText("Detached HEAD",{exact:true})).toBeVisible();
  await expect(row("/main/checkout").locator("code")).toHaveCount(0);
  await open("/linked/checkout").click();
  await expect.poll(()=>page.evaluate(()=>typeof window.releaseWorktree)).toBe("function");
  await open("/detached/checkout").click();
  await expect(page.getByRole("status").filter({hasText:"Worktree path no longer belongs to this repository."})).toBeVisible();
  expect(await page.evaluate(()=>{
    const pending=window.worktreeCalls.find(call=>["open_worktree","open_worktree_light"].includes(call.action));
    return window.cancelledWorktreeReads.includes(pending.requestId);
  })).toBe(true);
  await page.evaluate(async()=>{
    window.releaseWorktree();
    await new Promise(requestAnimationFrame);
  });
  await expect(page.getByRole("button",{name:"Browse current branch"})).toHaveText("Detached HEAD");
  await open("/linked/checkout").click();
  await expect(page.getByRole("button",{name:"Browse current branch"})).toHaveText("topic");
  expect(await page.evaluate(()=>window.worktreeCalls.filter(call=>["open_worktree","open_worktree_light"].includes(call.action))
    .map(({path,arg})=>[path,arg]))).toEqual([
    ["/main/checkout","/linked/checkout"],["/main/checkout","/detached/checkout"],["/main/checkout","/linked/checkout"]
  ]);
});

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
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveText("repo");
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
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveText("repo");
  const toolbar=page.getByRole("navigation",{name:"Git actions"});
  await expect(toolbar.getByRole("button",{name:"Remotes",exact:true})).toBeVisible();
  await toolbar.getByRole("button",{name:"Remotes",exact:true}).click();
  await expect(page.getByText("origin",{exact:true})).toBeVisible();
  await expect(page.locator(".remote-card")).not.toContainText("secret");
  await page.getByRole("button",{name:"Edit fetch URL"}).click();
  await page.getByLabel("New fetch URL").fill("https://gitlab.com/team/repo.git");
  await page.getByRole("button",{name:"Save URL"}).click();
  await expect(page.getByRole("dialog",{name:"Edit fetch URL"})).toHaveCount(0);
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: team");
  await page.getByRole("button",{name:"Remove",exact:true}).click();
  await page.getByRole("dialog",{name:"Remove remote"}).getByRole("button",{name:"Cancel"}).click();
  expect(await page.evaluate(()=>window.calls.includes("remote_remove"))).toBe(false);
  await page.getByRole("button",{name:"Remove",exact:true}).click();
  await page.getByRole("dialog",{name:"Remove remote"}).getByRole("button",{name:"Remove remote"}).click();
  await expect(page.getByText("No Git remotes configured for this repository.")).toBeVisible();
  await expect(toolbar.getByRole("button",{name:"Add remote",exact:true})).toBeVisible();
  await expect(page.locator(".project-switcher .project-select-trigger")).toHaveAttribute("aria-description","Workspace: Local repositories");
  await toolbar.getByRole("button",{name:"Add remote",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Connect repository"}).getByRole("button",{name:"Add remote",exact:true}).last()).toBeVisible();
});
