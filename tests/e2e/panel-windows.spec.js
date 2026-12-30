import {test,expect} from "@playwright/test";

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
  const sidebar=page.locator(".sidebar");
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator(".panel-window-bar")).toHaveCount(0);
  const before=await sidebar.boundingBox();
  await page.getByRole("separator",{name:"Resize sidebar"}).press("ArrowRight");
  expect((await sidebar.boundingBox()).width).toBeGreaterThan(before.width);
  await page.getByRole("button",{name:"Arrange workspace"}).click();
  await expect(page.getByRole("button",{name:/Move sidebar/})).toHaveCount(0);
});

test("history windows move, resize and dock while retaining selection",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  const history=page.locator(".history-list-window");
  await expect(history).toBeVisible();
  await drag(page,page.getByRole("button",{name:"Move Commit history"}),60,45);
  await expect(history).toHaveClass(/panel-floating/);
  const before=await history.boundingBox();
  await drag(page,page.getByRole("button",{name:"Resize Commit history"}),-70,-50);
  const after=await history.boundingBox();
  expect(after.width).toBeLessThan(before.width);
  expect(after.height).toBeLessThan(before.height);
  await page.getByRole("button",{name:"Dock Commit history"}).click();
  await expect(history).not.toHaveClass(/panel-floating/);
  await page.getByRole("button",{name:"Float Commit details"}).click();
  await expect(page.locator(".revision-inspector")).toHaveClass(/panel-floating/);
  await page.reload();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".revision-inspector")).toHaveClass(/panel-floating/);
  await page.getByTitle("Settings").click();
  await page.setViewportSize({width:680,height:500});
  const floating=await page.locator(".revision-inspector").boundingBox();
  expect(floating.x).toBeGreaterThanOrEqual(0);
  expect(floating.y).toBeGreaterThanOrEqual(0);
  expect(floating.x+floating.width).toBeLessThanOrEqual(680);
  expect(floating.y+floating.height).toBeLessThanOrEqual(500);
  const dialog=page.getByRole("dialog",{name:"Settings"});
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  })).toBe(true);
});

test("the project tree resizes vertically in a narrow window",async({page})=>{
  await page.setViewportSize({width:760,height:800});
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Project files"}).click();
  const tree=page.locator(".project-files-tree"),before=await tree.boundingBox();
  await drag(page,page.getByRole("button",{name:"Resize Project tree"}),0,35);
  expect((await tree.boundingBox()).height).toBeGreaterThan(before.height);
});

test("settings stays a standard dialog and project panes can float",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  await page.getByTitle("Settings").click();
  const dialog=page.getByRole("dialog",{name:"Settings"});
  await expect(dialog.getByRole("button",{name:"Move dialog"})).toHaveCount(0);
  await expect(dialog.getByRole("button",{name:"Resize dialog"})).toHaveCount(0);
  await dialog.getByRole("button",{name:"Done"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Project files"}).click();
  await page.getByRole("button",{name:"Float Project tree"}).click();
  await expect(page.locator(".project-files-tree")).toHaveClass(/panel-floating/);
  await page.getByRole("button",{name:"Dock Project tree"}).click();
  await expect(page.locator(".project-files-tree")).not.toHaveClass(/panel-floating/);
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
