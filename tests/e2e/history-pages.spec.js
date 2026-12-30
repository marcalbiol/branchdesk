import {test,expect} from "@playwright/test";

test("compact history keeps commits reachable",async({page})=>{
  await page.setViewportSize({width:540,height:420});
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  const row=page.locator(".history-virtual .log-row").first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed","true");
});

test("history loads pages and keeps the graph list windowed",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/history-pages";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    const commits=Array.from({length:105},(_,i)=>({hash:"hash"+i,parents:i<104?"hash"+(i+1):"",
      subject:"Commit "+i,author:"Fixture",date:i===0?"2026-12-30T14:37:52+01:00":"today"}));
    window.pageOffsets=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return commits.slice(0,100);
      if(args.action==="log_page"){
        window.pageOffsets.push(args.arg);const offset=Number(args.arg);return commits.slice(offset,offset+100);
      }
      if(args.action==="revision_files")return {base:"",target:args.arg,files:[]};
      return {path,name:"history",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const list=page.locator(".history-virtual");
  await expect(list.locator(".log-row").first()).toContainText("Commit 0");
  await expect(list.locator(".log-row").first().locator(".log-date")).toHaveText("2026-12-30 14:37");
  await expect(page.locator(".branch-commit-summary time")).toHaveText("2026-12-30 14:37");
  expect(await list.locator(".log-row").count()).toBeLessThan(50);
  await list.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(list.getByRole("button",{name:/Commit 99/})).toBeVisible();
  await page.getByRole("button",{name:"Load more commits"}).click();
  expect(await page.evaluate(()=>window.pageOffsets)).toEqual(["100"]);
  await list.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(list.getByRole("button",{name:/Commit 104/})).toBeVisible();
  await expect(page.getByRole("button",{name:"Load more commits"})).toHaveCount(0);
  await list.getByRole("button",{name:/Commit 104/}).click();
  await expect(list.getByRole("button",{name:/Commit 104/})).toHaveClass(/log-selected/);
});

test("an old history page cannot append after references refresh",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/history-refresh";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    window.updated=false;
    const first=Array.from({length:100},(_,i)=>({hash:"old"+i,parents:"",subject:"Old "+i,author:"Fixture",date:"today"}));
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return window.updated?[{hash:"new",parents:"",subject:"New head",author:"Fixture",date:"today"}]:first;
      if(args.action==="log_page")return new Promise(resolve=>{window.releasePage=()=>resolve([{hash:"stale",subject:"Stale page",parents:""}]);});
      if(args.action==="revision_files")return {base:"",target:args.arg,files:[]};
      return {path,name:"history",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[],historyKey:window.updated?"v2":"v1"};
    }};
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await page.getByRole("button",{name:"Load more commits"}).click();
  await expect.poll(()=>page.evaluate(()=>typeof window.releasePage)).toBe("function");
  await page.evaluate(()=>{window.updated=true;});
  await page.keyboard.press("Control+r");
  await expect(page.locator(".history-virtual")).toContainText("New head");
  await page.evaluate(()=>window.releasePage());
  await expect(page.locator(".history-virtual")).not.toContainText("Stale page");
});

test("commit history combines server filters and clears them independently",async({page})=>{
  await page.addInitScript(()=>{
    const path="/tmp/history-filters";
    localStorage.setItem("branchdesk.workspace",JSON.stringify({groups:[],activeGroup:"",activePath:path}));
    const commits=[
      {hash:"recent-a1",parents:"old-b2",subject:"Refresh authentication",author:"Ana",date:new Date().toISOString()},
      {hash:"recent-c3",parents:"old-b2",subject:"Document filters",author:"Marc",date:new Date().toISOString()},
      {hash:"old-b2",parents:"",subject:"Initial history",author:"Ana",date:"2020-01-01T10:00:00Z"}
    ];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return commits;
      if(args.action==="history_search"){
        const f=JSON.parse(args.arg);window.lastHistoryFilter=f;
        return commits.filter(c=>(!f.text||c.subject.toLowerCase().includes(f.text.toLowerCase()))&&
          (!f.author||c.author.includes(f.author))&&(f.age==="all"||Date.parse(c.date)>Date.now()-7*86400000));
      }
      if(args.action==="revision_files")return {base:"",target:args.arg,files:[]};
      return {path,name:"history",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const list=page.locator(".history-virtual");
  await expect(list.locator(".log-row")).toHaveCount(3);
  await page.getByLabel("Filter commits by author").fill("Ana");
  await expect(list.locator(".log-row")).toHaveCount(2);
  await page.getByLabel("Search commit history").fill("refresh");
  await expect(list.locator(".log-row")).toHaveCount(1);
  await expect(list).toContainText("Refresh authentication");
  await page.getByLabel("Filter commits by branch").selectOption("HEAD");
  await page.getByLabel("Filter commits by path").fill("docs");
  await expect.poll(()=>page.evaluate(()=>window.lastHistoryFilter)).toMatchObject({reference:"HEAD",path:"docs",text:"refresh",author:"Ana"});
  await page.getByRole("button",{name:"Remove Path filter"}).click();
  await expect(page.getByLabel("Filter commits by branch")).toHaveValue("HEAD");
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(page.getByLabel("Filter commits by branch")).toHaveValue("");
  await page.getByLabel("Filter commits by date").selectOption("7d");
  await expect(list.locator(".log-row")).toHaveCount(2);
});
