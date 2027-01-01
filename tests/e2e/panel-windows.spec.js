import {test,expect} from "@playwright/test";

test("the arrange menu follows the selected theme",async({page})=>{
  await page.goto("/");
  await page.getByTitle("Settings").click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  await settings.getByLabel("Theme").selectOption("light");
  await settings.getByRole("button",{name:"Done"}).click();
  await page.getByRole("button",{name:"Arrange workspace"}).click();
  const menu=page.getByRole("dialog",{name:"Arrange workspace"});
  await expect(menu).toHaveAttribute("data-theme","light");
  await expect(menu).toHaveCSS("background-color","rgb(244, 245, 248)");
});

async function drag(page,locator,dx,dy){
  const box=await locator.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+dx,box.y+box.height/2+dy,{steps:8});
  await page.mouse.up();
}

test("the workspace sidebar stays docked and can be resized",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const sidebar=page.locator(".sidebar");
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator(".panel-window-bar")).toHaveCount(0);
  const before=await sidebar.boundingBox();
  await page.getByRole("separator",{name:"Resize sidebar"}).press("ArrowRight");
  expect((await sidebar.boundingBox()).width).toBeGreaterThan(before.width);
  await page.getByRole("button",{name:"Arrange workspace"}).click();
  await expect(page.getByRole("button",{name:/Move sidebar/})).toHaveCount(0);
});

test("history windows restore floating state and can dock",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>{
    if(sessionStorage.getItem("panel-fixture-seeded"))return;
    localStorage.setItem("branchdesk.panel.revision-inspector",JSON.stringify({floating:true,rect:{x:10,y:10,width:400,height:300},dockSize:320}));
    sessionStorage.setItem("panel-fixture-seeded","1");
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  const history=page.locator(".history-list-window");
  await expect(history).toBeVisible();
  await expect(history).not.toHaveClass(/panel-floating/);
  await expect(page.getByRole("button",{name:"Float Commit history"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Dock Commit details"})).toBeVisible();
  await page.getByRole("button",{name:"Dock Commit details"}).click();
  await expect(page.locator(".revision-inspector")).not.toHaveClass(/panel-floating/);
  await page.reload();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".revision-inspector")).not.toHaveClass(/panel-floating/);
});

test("the project tree resizes vertically in a narrow window",async({page})=>{
  await page.setViewportSize({width:760,height:800});
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Project files"}).click();
  const tree=page.locator(".project-files-tree"),before=await tree.boundingBox();
  await drag(page,page.getByRole("button",{name:"Resize Project tree"}),0,35);
  expect((await tree.boundingBox()).height).toBeGreaterThan(before.height);
});

test("settings stays a standard dialog and project tree retains resizing",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  await page.getByTitle("Settings").click();
  const dialog=page.getByRole("dialog",{name:"Settings"});
  await expect(dialog.getByRole("button",{name:"Move dialog"})).toHaveCount(0);
  await expect(dialog.getByRole("button",{name:"Resize dialog"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"Done"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Project files"}).click();
  await expect(page.locator(".project-files-tree")).not.toHaveClass(/panel-floating/);
  await expect(page.getByRole("button",{name:"Float Project tree"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Resize Project tree"})).toBeVisible();
});

test("arrange workspace menu stays inside the viewport",async({page})=>{
  await page.setViewportSize({width:540,height:420});
  await page.goto("/");
  const trigger=page.getByRole("button",{name:"Arrange workspace"});
  await trigger.click();
  const menu=page.getByRole("dialog",{name:"Arrange workspace"});
  await expect(menu).toBeVisible();
  const rect=await menu.boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x+rect.width).toBeLessThanOrEqual(540);
  expect(rect.y+rect.height).toBeLessThanOrEqual(420);
  await menu.getByRole("button",{name:"Move Project files down"}).click();
  await expect(page.getByRole("navigation",{name:"Workspace navigation"}).locator("button[data-section]").first()).toHaveAttribute("data-section","changes");
});
