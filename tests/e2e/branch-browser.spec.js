import {test,expect} from "@playwright/test";

test("recent branches track checkout, not history selection, and can be hidden",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  const group=browser.locator(".reference-tree-group").filter({has:page.getByRole("button",{name:/^Recent branches/})});
  await expect(group.getByRole("button",{name:"Recent branch feature/auth-refresh"})).toBeVisible();
  await browser.getByRole("button",{name:"develop",exact:true}).click();
  await expect(group.getByRole("button",{name:"Recent branch develop"})).toHaveCount(0);
  await browser.getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"Checkout",exact:true}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await expect(group.getByRole("button").nth(1)).toHaveAccessibleName("Recent branch main");
  await expect(group.getByRole("button",{name:"Recent branch feature/auth-refresh"})).toBeVisible();
  await group.getByRole("button",{name:/^Recent branches/}).click();
  await expect(group.getByRole("button",{name:"Recent branch main"})).toHaveCount(0);
  const toggle=browser.getByRole("button",{name:"Show recent branches"});
  await toggle.click();
  await expect(group).toHaveCount(0);
  await page.reload();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await expect(toggle).toHaveAttribute("aria-pressed","false");
});

test("the checked-out branch icon has an accent in both themes",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  const local=browser.locator(".reference-tree-group").filter({has:page.getByRole("button",{name:/^Local branches/})});
  const current=local.locator(".branch-item.active-branch");
  await expect(current).toHaveCount(1);
  await expect(current.locator(".current-branch-icon")).toBeVisible();
  await page.getByTitle("Settings").click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  await settings.getByLabel("Theme").selectOption("light");
  await settings.getByRole("button",{name:"Done"}).click();
  await expect(current.locator(".current-branch-icon")).toBeVisible();
});

test("directory grouping can be folded, searched and switched to a flat list",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  const grouping=browser.getByRole("button",{name:"Group by directory"});
  await expect(grouping).toHaveAttribute("aria-pressed","true");
  await browser.getByRole("button",{name:"Collapse directory feature"}).click();
  await expect(browser.getByRole("button",{name:"feature/auth-refresh",exact:true})).toHaveCount(0);
  await browser.getByLabel("Search branches or tags").fill("auth-refresh");
  await browser.getByRole("button",{name:"feature/auth-refresh",exact:true}).click();
  await expect(page.getByRole("region",{name:"Reference history"})).toContainText("Branch · feature/auth-refresh");
  await browser.getByLabel("Search branches or tags").fill("");
  await browser.getByRole("button",{name:"Collapse directory origin"}).click();
  await expect(browser.getByRole("button",{name:"origin/main",exact:true})).toHaveCount(0);
  await grouping.click();
  await expect(browser.getByRole("button",{name:"origin/main",exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await expect(grouping).toHaveAttribute("aria-pressed","false");
  await expect(browser.getByRole("button",{name:"feature/auth-refresh",exact:true})).toBeVisible();
});

test("changing grouping or search returns the reference list to the top",async({page})=>{
  await page.addInitScript(()=>{
    const state={path:"/repos/many",name:"many",branch:"main",
      branches:["main",...Array.from({length:100},(_,i)=>"feature/branch-"+i)],remotes:[],changes:[]};
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      if(["log","log_page","tag_list","remote_list"].includes(args.action))return [];
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  const list=browser.locator(".branch-browser-list");
  await browser.getByRole("button",{name:"feature/branch-99",exact:true}).scrollIntoViewIfNeeded();
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await browser.getByRole("button",{name:"Group by directory"}).click();
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(0);
  await browser.getByRole("button",{name:"feature/branch-99",exact:true}).scrollIntoViewIfNeeded();
  await browser.getByLabel("Search branches or tags").fill("branch-9");
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(0);
});

test("compact navigation exposes optional labels and keeps branch browsing separate from checkout",async({page})=>{
  await page.goto("/");
  const nav=page.getByRole("navigation",{name:"Workspace navigation"});
  await expect(nav.getByRole("button",{name:"Branches",exact:true})).toHaveCount(0);
  await expect(nav.getByRole("button",{name:"Git log",exact:true})).toBeVisible();
  await nav.getByRole("button",{name:"Navigation labels"}).click();
  await expect(nav.locator(".navigation-labels")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav.locator(".navigation-labels")).toHaveCount(0);
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  const firstLocal=browser.locator(".reference-tree-group").filter({has:page.getByRole("button",{name:/^Local branches/})})
    .locator(".reference-tree-items").getByRole("button").first();
  await expect(firstLocal).toHaveAccessibleName("main");
  await expect(firstLocal.locator(".primary-branch-icon")).toBeVisible();
  await expect(browser.getByRole("button",{name:"feature/auth-refresh",exact:true})).toContainText("Current");
  const localGroup=browser.getByRole("button",{name:/Local branches/});
  await localGroup.click();
  await expect(localGroup).toHaveAttribute("aria-expanded","false");
  await expect(browser.getByRole("button",{name:"main",exact:true})).toHaveCount(0);
  await localGroup.click();
  await browser.getByRole("button",{name:"Remote",exact:true}).click();
  await browser.getByRole("button",{name:"origin/main",exact:true}).click();
  await expect(page.getByRole("region",{name:"Reference history"})).toContainText("Remote branch · origin/main");
  await browser.getByRole("button",{name:"All",exact:true}).click();
  await browser.getByLabel("Search branches or tags").fill("main");
  await expect(browser.getByRole("button",{name:"main",exact:true})).toBeVisible();
  await expect(browser.getByRole("button",{name:"develop",exact:true})).toHaveCount(0);
  await browser.getByRole("button",{name:"main",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
  await expect(page.getByRole("region",{name:"Reference history"})).toContainText("Branch · main");
  await expect(page.locator(".statusbar")).toContainText("feature/auth-refresh");
  await browser.getByLabel("Search branches or tags").fill("v1");
  await browser.getByRole("button",{name:"Tags",exact:true}).click();
  await browser.getByRole("button",{name:"v1.0.0",exact:true}).click();
  await expect(page.getByRole("region",{name:"Reference history"})).toContainText("Tag · v1.0.0");
  await browser.getByLabel("Search branches or tags").fill("absent");
  await expect(browser.getByText("No matching references")).toBeVisible();
});

test("branch and tag selections request the corresponding history without switching",async({page})=>{
  await page.addInitScript(()=>{
    const state={path:"/repos/test",name:"test",branch:"topic",branches:["topic","master","main"],remotes:[],changes:[]};
    window.refCalls=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return state.path;
      const {action,arg,value}=args;
      window.refCalls.push({action,arg,value});
      if(action==="tag_list")return [{name:"v2",hash:"abc"}];
      if(action==="remote_list")return ["origin/topic"];
      if(action==="log"||action==="log_page")return [];
      if(action==="history_search")return [{hash:"abcdef123456",parents:"",subject:JSON.parse(arg).reference,author:"Test",date:"Today"}];
      if(action==="revision_files")return {base:"",target:arg,files:[]};
      return state;
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const browser=page.getByRole("region",{name:"Branches and tags"});
  await expect(browser.locator(".reference-tree-group").filter({has:page.getByRole("button",{name:/^Local branches/})})
    .locator(".reference-tree-items").getByRole("button").first()).toHaveAccessibleName("main");
  await expect(browser.getByRole("button",{name:"master",exact:true}).locator(".primary-branch-icon")).toBeVisible();
  await browser.getByRole("button",{name:"topic",exact:true}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("refs/heads/topic");
  await browser.getByRole("button",{name:"Tags",exact:true}).click();
  await browser.getByRole("button",{name:"v2",exact:true}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("refs/tags/v2");
  await browser.getByRole("button",{name:"Remote",exact:true}).click();
  await browser.getByRole("button",{name:"origin/topic",exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"View reference history"}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("refs/remotes/origin/topic");
  const calls=await page.evaluate(()=>window.refCalls);
  expect(calls.filter(c=>c.action==="history_search").map(c=>JSON.parse(c.arg).reference)).toContain("refs/tags/v2");
  expect(calls.some(c=>c.action==="switch")).toBe(false);
});
