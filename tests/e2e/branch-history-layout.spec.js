import {test,expect} from "@playwright/test";

for (const size of [{width:1280,height:800},{width:1000,height:600}]) {
  test(`branch history and details stay in view at ${size.width}×${size.height}`,async({page})=>{
    await page.setViewportSize(size);
    await page.addInitScript(()=>{
      const state={path:"/repos/layout",name:"layout",branch:"main",branches:["main","topic"],remotes:[],changes:[]};
      window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
        if(cmd==="plugin:dialog|open")return state.path;
        const {action,arg}=args;
        if(action==="tag_list"||action==="remote_list"||action==="log"||action==="log_page")return [];
        if(action==="branch_log")return Array.from({length:100},(_,i)=>({hash:(arg+i).padEnd(40,"a"),parents:"",subject:`${arg} commit ${i}`,author:"Test",date:"Today"}));
        if(action==="revision_files")return {base:"",target:arg,files:[{path:"src/example.ts",status:"M"}]};
        if(action==="revision_content")return {original:"old\n",modified:"new\n"};
        return state;
      }};
    });
    await page.goto("/");
    await page.locator(".repo-picker").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
    const browser=page.getByRole("region",{name:"Branches and tags"});
    await browser.getByRole("button",{name:"main",exact:true}).click();
    const pane=page.getByRole("region",{name:"Reference history"});
    const history=pane.locator(".log-table");
    const details=pane.locator(".revision-inspector");
    await expect(details).toBeVisible();
    const withinViewport=async()=>{
      const box=await details.boundingBox();
      expect(box.y+box.height).toBeLessThanOrEqual(size.height);
      expect(box.height).toBeGreaterThan(80);
    };
    await withinViewport();
    await history.evaluate(el=>{el.scrollTop=500;});
    await expect.poll(()=>history.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await history.getByRole("button",{name:/main commit 20/}).click();
    await expect(history.locator(".log-selected")).toContainText("main commit 20");
    await withinViewport();
    await browser.getByRole("button",{name:"topic",exact:true}).click();
    await expect(pane).toContainText("Branch · topic");
    await expect(history.getByRole("button",{name:/topic commit 0/})).toBeVisible();
    await expect.poll(()=>history.evaluate(el=>el.scrollTop)).toBe(0);
    await withinViewport();
    expect(await pane.evaluate(el=>el.scrollTop)).toBe(0);
  });
}
