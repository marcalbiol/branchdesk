import {test,expect} from "@playwright/test";

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>{
    const paths=["/trees/alpha","/trees/beta"];
    localStorage.setItem("branchdesk.repos",JSON.stringify(paths));
    localStorage.setItem("branchdesk.settings",JSON.stringify({refreshSeconds:0}));
    const held=new Map();
    window.calls={};
    window.cancelled=[];
    window.requestIds={};
    window.failNext="";
    window.branches={};
    window.hold=key=>held.set(key,null);
    window.pending=key=>typeof held.get(key)==="function";
    window.release=key=>{held.get(key)();held.delete(key);};
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="cancel_git_reads"){window.cancelled.push(...args.requestIds);return;}
      if(cmd!=="git_request")throw Error(cmd);
      const {path,action,value,requestId}=args;
      const name=path.split("/").pop();
      const key=name+"-"+(action==="open_light"?"open":action);
      window.requestIds[key]=requestId;
      window.calls[key]=(window.calls[key]||0)+1;
      const staged=window.staged===path;
      const stale=held.get(key)===null;
      if(stale)await new Promise(resolve=>held.set(key,resolve));
      if(action==="stage"){window.staged=path;return true;}
      if(window.failNext===key){window.failNext="";throw Error("missing worktree");}
      const label=stale&&!window.fresh?"stale":name;
      if(action==="revision_files")return {files:[],target:value,base:""};
      if(action==="log")return [{hash:"1234567",subject:label+" history",author:"test",date:"today"}];
      if(action==="content")return {original:"old",modified:label+" content "+value};
      const changes=[{path:"same.txt",index:staged?"M":" ",work:staged&&!window.mixed?" ":"M",conflict:false}];
      if(action==="worktree_status")return {changes};
      return {path,name:label,branch:window.branches[name]||"main",branches:["main"],remotes:[],remoteDetails:[],
        changes:["open_light","status_metadata"].includes(action)?[]:changes};
    }};
  });
  await page.goto("/");
});

test("switching cancels obsolete native reads and keeps the new diff",async({page})=>{
  await page.evaluate(()=>window.hold("alpha-content"));
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-content");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  expect(await page.evaluate(()=>window.cancelled.includes(window.requestIds["alpha-content"]))).toBe(true);
  await release(page,"alpha-content");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
});
async function choose(page,name){
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByText(name,{exact:true}).click();
}
async function waitForRequest(page,key){
  await page.waitForFunction(k=>window.pending(k),key);
}
async function release(page,key){
  await page.evaluate(async k=>{
    window.release(k);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  },key);
}

test("latest repository selection wins over a late open",async({page})=>{
  await page.evaluate(()=>window.hold("alpha-open"));
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-open");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await release(page,"alpha-open");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
});

for(const action of ["status","log","content"])test("A → B → A ignores old "+action,async({page})=>{
  const key="alpha-"+action;
  await page.evaluate(k=>window.hold(k),key);
  await choose(page,"alpha");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await page.getByLabel("Commit message").fill("draft A");
  if(action==="status")await page.keyboard.press("Control+r");
  if(action==="log")await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await waitForRequest(page,key);
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await page.getByLabel("Commit message").fill("draft B");
  await choose(page,"alpha");
  if(action==="log")await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:/Local changes/}).click();
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("alpha history");
  await release(page,key);
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await expect(page.locator(".log-subject").first()).toHaveText("alpha history");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:/Local changes/}).click();
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await expect(page.getByLabel("Commit message")).toHaveValue("draft A");
});

test("A → B → A ignores content from an earlier refresh of the same file",async({page})=>{
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.evaluate(()=>window.hold("alpha-content"));
  await page.keyboard.press("Control+r");
  await waitForRequest(page,"alpha-content");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await release(page,"alpha-content");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
});

test("a new refresh supersedes pending opening history",async({page})=>{
  await page.evaluate(()=>window.hold("alpha-log"));
  await choose(page,"alpha");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  expect(await page.evaluate(()=>window.calls["alpha-log"]||0)).toBe(0);
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await waitForRequest(page,"alpha-log");
  await page.keyboard.press("Control+r");
  await expect(page.locator(".log-subject").first()).toHaveText("alpha history");
  await release(page,"alpha-log");
  await expect(page.locator(".log-subject").first()).toHaveText("alpha history");
});

test("pending summary is worktree-specific, replaced on success and evicted on failure",async({page})=>{
  await page.evaluate(()=>{window.fresh=true;window.branches.alpha="feature-A";});
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await page.evaluate(()=>{window.hold("alpha-open");window.branches.alpha="new-A";});
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-open");
  const pending=page.locator(".opening-summary");
  await expect(pending).toContainText("feature-A");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await release(page,"alpha-open");
  await expect(pending).toHaveCount(0);
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await page.evaluate(()=>{window.hold("alpha-open");window.failNext="alpha-open";});
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-open");
  await expect(pending).toContainText("new-A");
  await release(page,"alpha-open");
  await expect(pending).toHaveCount(0);
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("beta");
  await page.evaluate(()=>window.hold("alpha-open"));
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-open");
  await expect(pending).toContainText("Opening");
  await expect(pending).not.toContainText("new-A");
  await release(page,"alpha-open");
});

test("repeated reads share only an in-flight request for the same activation",async({page})=>{
  await page.evaluate(()=>{window.fresh=true;window.hold("alpha-open");});
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-open");
  await choose(page,"alpha");
  expect(await page.evaluate(()=>window.calls["alpha-open"])).toBe(1);
  await release(page,"alpha-open");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.evaluate(()=>window.hold("alpha-status"));
  const before=await page.evaluate(()=>window.calls["alpha-status"]||0);
  await page.keyboard.press("Control+r");
  await waitForRequest(page,"alpha-status");
  await page.keyboard.press("Control+r");
  expect(await page.evaluate(()=>window.calls["alpha-status"])).toBe(before+1);
  await release(page,"alpha-status");
  await page.keyboard.press("Control+r");
  await expect.poll(()=>page.evaluate(()=>window.calls["alpha-status"])).toBe(before+2);
});

test("staging supersedes an earlier status read",async({page})=>{
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.evaluate(()=>window.hold("alpha-status"));
  const before=await page.evaluate(()=>window.calls["alpha-status"]||0);
  await page.keyboard.press("Control+r");
  await waitForRequest(page,"alpha-status");
  await page.getByTitle("Stage file").click();
  await expect.poll(()=>page.evaluate(()=>window.calls["alpha-status"])).toBe(before+2);
  const staged=page.getByRole("button",{name:/^Staged/});
  await expect(staged).toContainText("1");
  await release(page,"alpha-status");
  await expect(staged).toContainText("1");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
});

test("reopening a staged scope ignores a file now only in the worktree",async({page})=>{
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.getByTitle("Stage file").click();
  await expect(page.getByRole("button",{name:/^Staged/})).toContainText("1");
  await page.getByRole("button",{name:/^Staged/}).click();
  await expect(page.getByTitle("Unstage file")).toBeVisible();
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await page.evaluate(()=>window.staged=null);
  await choose(page,"alpha");
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("alpha");
  await expect(page.locator(".scope-tabs .chosen")).toContainText("Staged");
  await expect(page.locator(".file-list")).toContainText("No staged changes");
  await expect(page.locator(".diff-stage")).toHaveCount(0);
  await expect(page.locator(".diff-scroll")).not.toContainText("alpha content");
});

test("initial content cannot overwrite a newer refresh in the same scope",async({page})=>{
  await page.evaluate(()=>window.hold("alpha-content"));
  await choose(page,"alpha");
  await waitForRequest(page,"alpha-content");
  await page.keyboard.press("Control+r");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await release(page,"alpha-content");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
});

test("a stage completing after A → B → A revalidates A without disturbing B",async({page})=>{
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await page.evaluate(()=>window.hold("alpha-stage"));
  await page.getByTitle("Stage file").click();
  await waitForRequest(page,"alpha-stage");
  await choose(page,"beta");
  await expect(page.locator(".diff-scroll")).toContainText("beta content");
  await page.getByLabel("Commit message").fill("only B");
  await choose(page,"alpha");
  await expect(page.locator(".diff-scroll")).toContainText("alpha content");
  await release(page,"alpha-stage");
  await expect(page.getByRole("button",{name:/^Staged/})).toContainText("1");
  await choose(page,"beta");
  await expect(page.getByLabel("Commit message")).toHaveValue("only B");
  await expect(page.getByRole("button",{name:/^Staged/})).toContainText("0");
});

test("pending staged content never displays the working tree diff",async({page})=>{
  await page.evaluate(()=>{window.mixed=true;window.staged="/trees/alpha";window.fresh=true;});
  await choose(page,"alpha");
  const diff=page.locator(".diff-scroll");
  await expect(diff).toContainText("alpha content work");
  await page.evaluate(()=>window.hold("alpha-content"));
  await page.getByRole("button",{name:/^Staged/}).click();
  await waitForRequest(page,"alpha-content");
  await expect(diff).not.toContainText("alpha content work");
  await release(page,"alpha-content");
  await expect(diff).toContainText("alpha content staged");
});
