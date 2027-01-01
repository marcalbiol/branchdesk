import {test, expect} from "@playwright/test";

test("branch browsing keeps commits and their inspector side by side", async ({page}) => {
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>{
    const state={path:"/repos/layout",name:"layout",branch:"main",branches:["main","topic"],remotes:[],changes:[]};
    window.diffRequests=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      const {action,arg}=args;
      if(action==="history_search"){
        const f=JSON.parse(arg);
        if(f.text)return [{hash:"topic-82",parents:"",subject:"topic commit 82",author:"Test Author",date:"Today"}];
        const branch=f.reference.replace("refs/heads/","");
        return Array.from({length:100},(_,i)=>({
          hash:branch+"-"+i,parents:"",subject:branch+" commit "+i,author:"Test Author",date:"Today"
        }));
      }
      if(["tag_list","remote_list","log","log_page"].includes(action))return [];
      if(action==="revision_files")return {
        base:"",target:arg,files:Array.from({length:35},(_,i)=>({path:arg+"/file-"+i+".js",status:"M"}))
      };
      if(action==="revision_content"){
        window.diffRequests.push(arg);
        return {original:"const value = 0;\n",modified:"const value = 1;\n"};
      }
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const branches=page.getByRole("region",{name:"Branches and tags"});
  const pane=page.getByRole("region",{name:"Reference history"});
  const history=pane.locator(".log-table");
  const changedFiles=pane.getByRole("region",{name:"Changed files"});
  const details=pane.getByRole("region",{name:"Commit details"});
  await branches.getByRole("button",{name:"main",exact:true}).click();
  await expect(details).toContainText("main commit 0");
  await expect(changedFiles.getByRole("button",{name:/main-0\/file-0/})).toBeVisible();
  const assertColumns=async()=>{
    const logBox=await history.boundingBox();
    const fileBox=await changedFiles.boundingBox();
    const detailBox=await details.boundingBox();
    expect(fileBox.x).toBeGreaterThanOrEqual(logBox.x+logBox.width);
    expect(fileBox.y).toBeLessThan(logBox.y+logBox.height);
    expect(detailBox.y+detailBox.height).toBeLessThanOrEqual(page.viewportSize().height);
    expect(await pane.evaluate(el=>el.scrollHeight)).toBeLessThanOrEqual(await pane.evaluate(el=>el.clientHeight));
  };
  await assertColumns();
  const initialWidth=(await changedFiles.boundingBox()).width;
  await pane.getByRole("separator",{name:"Resize commit inspector"}).press("ArrowLeft");
  expect((await changedFiles.boundingBox()).width).toBeGreaterThan(initialWidth);
  await history.evaluate(el=>{el.scrollTop=500;});
  await history.getByRole("button",{name:/main commit 20/}).click();
  await expect(details).toContainText("main commit 20");
  await expect(history.getByRole("button",{name:/main commit 20/})).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(()=>window.diffRequests)).toEqual([]);
  const offset=await history.evaluate(el=>el.scrollTop);
  const file=changedFiles.getByRole("button",{name:/main-20\/file-0/});
  await file.click();
  expect(await page.evaluate(()=>window.diffRequests)).toEqual([]);
  await file.press("Control+d");
  const diff=page.getByRole("dialog",{name:"File diff"});
  await expect(diff.getByText("const value = 1;")).toBeVisible();
  expect(await page.evaluate(()=>window.diffRequests)).toEqual(["main-20/file-0.js"]);
  await page.keyboard.press("Escape");
  await expect(diff).toHaveCount(0);
  await expect(file).toBeFocused();
  expect(await history.evaluate(el=>el.scrollTop)).toBe(offset);
  await page.setViewportSize({width:960,height:620});
  await branches.getByRole("button",{name:"topic",exact:true}).click();
  await expect(details).toContainText("topic commit 0");
  await expect(changedFiles.getByRole("button",{name:/topic-0\/file-0/})).toBeVisible();
  expect(await history.evaluate(el=>el.scrollTop)).toBe(0);
  await assertColumns();
  await pane.getByRole("searchbox",{name:"Search commit history"}).fill("topic commit 82");
  await expect(details).toContainText("topic commit 82");
  await expect(history.getByRole("button")).toHaveCount(1);
  await expect(page.getByRole("heading",{name:"Git log",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Console",exact:true}).click();
  await branches.getByRole("button",{name:"main",exact:true}).click();
  await expect(pane.getByRole("heading",{name:"Branch · main"})).toBeVisible();
  await expect(pane.getByRole("searchbox",{name:"Search commit history"})).toHaveValue("topic commit 82");
  await expect(pane.getByLabel("Filter commits by branch")).toHaveValue("refs/heads/main");
  await pane.getByRole("button",{name:"All branches"}).click();
  await expect(pane.getByRole("heading",{name:"All branches"})).toBeVisible();
});

test("right-clicking an old commit opens revision actions",async({page})=>{
  await page.addInitScript(()=>{
    const state={path:"/repos/context",name:"context",branch:"main",branches:["main"],remotes:[],changes:[]};
    window.historyActions=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      const {action,arg}=args;
      if(["tag_list","remote_list","log","log_page"].includes(action))return action==="log"?[
        {hash:"commit-old-123456",parents:"",subject:"Older commit",author:"Tester",date:"2025-01-01T10:00:00Z"}
      ]:[];
      if(action==="revision_files")return {base:"",target:arg,files:[]};
      if(action==="cherry_pick"||action==="revert")window.historyActions.push([action,arg]);
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await page.getByRole("button",{name:/Older commit/}).click({button:"right"});
  const menu=page.getByRole("menu",{name:/Older commit/});
  await expect(menu.getByRole("menuitem",{name:"Copy Revision Number"})).toBeVisible();
  await menu.getByRole("menuitem",{name:"Cherry-pick"}).click();
  await expect(page.getByRole("dialog",{name:"Confirm history operation"})).toBeVisible();
  await page.getByRole("dialog",{name:"Confirm history operation"}).getByRole("button",{name:"Confirm"}).click();
  await expect.poll(()=>page.evaluate(()=>window.historyActions)).toEqual([["cherry_pick","commit-old-123456"]]);
});
