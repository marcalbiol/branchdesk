import {test,expect} from "@playwright/test";

test("project dropdown overlays the navbar and dismisses outside",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"dropdown",refreshSeconds:0}));
    const repos=Object.fromEntries(["nt-be","nt-fe","branchdesk","a-very-long-project-name"].map(name=>{
      const path="/repos/"+name;
      return [path,{path,name,branch:"main",branches:["main"],remotes:["origin"],
        remoteDetails:[{name:"origin",url:"https://github.com/team/"+name+".git"}],
        changes:[],aheadBehind:"0 0"}];
    }));
    const paths=Object.keys(repos);
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return paths.shift();
      if(cmd==="git_request"){
        if(args.action==="log")return [];
        if(args.action==="content")return {original:"",modified:""};
        return repos[args.path];
      }
      throw Error("Unexpected command "+cmd);
    }};
  });
  await page.goto("/");
  for(let i=0;i<4;i++){
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
    await expect(page.locator(".project-switcher .project-select-trigger")).toContainText(["nt-be","nt-fe","branchdesk","a-very-long-project-name"][i]);
  }
  const navbar=page.getByRole("navigation",{name:"Projects"});
  const header=page.locator(".titlebar");
  const trigger=header.getByRole("button",{name:/Switch project/});
  const before=await header.boundingBox();
  await trigger.click();
  const menu=header.getByRole("region",{name:"Project selector"});
  await expect(menu.getByRole("region",{name:"Recent projects"}).getByRole("button")).toHaveText([
    "a-very-long-project-namemain","branchdeskmain","nt-femain","nt-bemain"
  ]);
  const firstRecent=menu.getByRole("region",{name:"Recent projects"}).getByRole("button").first();
  expect(await firstRecent.evaluate(button=>{
    const rect=button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
  })).toBe(true);
  expect((await header.boundingBox()).height).toBe(before.height);
  expect(await menu.evaluate(el=>el.scrollWidth===el.clientWidth)).toBe(true);
  await page.locator(".workspace-bar").click();
  await expect(menu).toBeHidden();
  await trigger.click();
  await page.getByRole("heading",{name:"Local changes"}).click();
  await expect(menu).toBeHidden();
  await page.getByTitle("Settings").click();
  await page.getByLabel("Project navigation").selectOption("tabs");
  await page.getByRole("button",{name:"Done"}).click();
  const tabs=navbar.locator(".project-nav-tabs");
  await expect(tabs.locator(".project-tab-wrap")).toHaveCount(4);
  expect(await tabs.evaluate(el=>el.scrollWidth===el.clientWidth)).toBe(true);
  for(const tab of await tabs.locator(".project-tab-wrap").all()){
    const box=await tab.boundingBox(),remove=await tab.getByRole("button",{name:/Remove project/}).boundingBox();
    expect(remove.x+remove.width).toBeLessThanOrEqual(box.x+box.width);
  }
  await page.setViewportSize({width:520,height:800});
  await page.keyboard.press("Alt+1");
  await expect(tabs.locator(".project-tab-wrap.active")).toContainText("nt-be");
  await page.keyboard.press("Alt+4");
  await expect(tabs.locator(".project-tab-wrap.active")).toContainText("a-very-long-project-name");
  await expect.poll(async()=>tabs.evaluate(el=>{
    const active=el.querySelector(".active").getBoundingClientRect(),strip=el.getBoundingClientRect();
    return active.right<=strip.right+1&&active.left>=strip.left-1;
  })).toBe(true);
});

test("project tabs switch by keyboard and restore each worktree draft and diff position",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"tabs",refreshSeconds:0}));
    const projects=["/trees/main","/trees/topic"];
    let next=0;
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return projects[next++];
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="content"){
        const lines=Array.from({length:400},(_,i)=>"line "+i).join("\n");
        return {original:lines,modified:lines+"\nchange"};
      }
      const path=args.path,branch=path.endsWith("main")?"main":"topic";
      return {path,name:"project",branch,branches:[branch],remotes:[],remoteDetails:[],
        changes:[{path:"file.txt",index:" ",work:"M",conflict:false}]};
    }};
  });
  await page.goto("/");
  for(let i=0;i<2;i++){
    await page.locator(".project-switcher .project-select-trigger").click();
    await page.getByRole("button",{name:"Open repository…"}).click();
    await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("project");
  }
  await expect(page.locator(".project-tab-wrap")).toHaveCount(2);
  await expect(page.locator(".project-tab-branch")).toHaveText(["main","topic"]);
  await page.getByLabel("Commit message").fill("topic draft");
  await page.keyboard.press("Alt+1");
  await expect(page.locator(".project-tab-wrap.active")).toContainText("main");
  await page.getByLabel("Commit message").fill("main draft");
  await expect(page.locator(".diff-scroll")).toContainText("line 399");
  await page.locator(".diff-scroll").evaluate(el=>el.scrollTop=800);
  await expect.poll(()=>page.locator(".diff-scroll").evaluate(el=>el.scrollTop)).toBeGreaterThan(500);
  await page.keyboard.press("Alt+2");
  await expect(page.getByLabel("Commit message")).toHaveValue("topic draft");
  await page.keyboard.press("Alt+1");
  await expect(page.getByLabel("Commit message")).toHaveValue("main draft");
  await expect(page.locator(".diff-scroll")).toContainText("line 399");
  await expect.poll(()=>page.locator(".diff-scroll").evaluate(el=>el.scrollTop)).toBeGreaterThan(500);
  await expect.poll(()=>page.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem("branchdesk.workspace"));
    const project=saved?.groups.flatMap(group=>group.projects).find(item=>item.path==="/trees/main");
    return {path:saved?.activePath,message:project?.context?.message};
  })).toEqual({path:"/trees/main",message:"main draft"});
  await page.reload();
  await expect(page.getByLabel("Commit message")).toHaveValue("main draft");
  await expect.poll(()=>page.locator(".diff-scroll").evaluate(el=>el.scrollTop)).toBeGreaterThan(500);
});

test("project tabs remain available while another project opens",async({page})=>{
  await page.addInitScript(()=>{
    const projects=["a","b","c"].map(name=>({name,path:"/trees/"+name,context:{}}));
    localStorage.setItem("branchdesk.workspace",JSON.stringify({
      groups:[{id:"local",label:"Local",projects}],activeGroup:"local",activePath:"/trees/a"
    }));
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"tabs",refreshSeconds:0}));
    window.cancelled=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="cancel_git_reads"){window.cancelled.push(...args.requestIds);return;}
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(["open","open_light"].includes(args.action)&&args.path==="/trees/b"){
        window.openB=args.requestId;
        await new Promise(resolve=>{window.finishB=resolve;});
      }
      const name=args.path.split("/").pop();
      return {path:args.path,name,branch:"main",branches:["main"],remotes:[],changes:[]};
    }};
  });
  await page.goto("/");
  await expect(page.locator(".project-tab-wrap.active")).toContainText("a");
  await page.locator(".project-tab-select").getByText("b",{exact:true}).click();
  await page.waitForFunction(()=>!!window.openB);
  await page.locator(".project-tab-select").getByText("c",{exact:true}).click();
  await expect(page.locator(".project-tab-wrap.active")).toContainText("c");
  expect(await page.evaluate(()=>window.cancelled.includes(window.openB))).toBe(true);
  await page.evaluate(()=>window.finishB());
  await expect(page.locator(".project-tab-wrap.active")).toContainText("c");
});
