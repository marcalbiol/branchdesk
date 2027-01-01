import {test, expect} from "@playwright/test";

test.beforeEach(async({page})=>{
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Local changes"})).toBeVisible();
});

test("review split and inline diffs, stage and commit",async({page})=>{
  await expect(page.locator(".split-diff")).toBeVisible();
  await page.getByTitle("Edit and resolve conflict").click();
  await page.getByRole("button",{name:"Accept yours"}).click();
  await page.getByRole("button",{name:"Apply and mark resolved"}).click();
  await page.getByRole("button",{name:"Inline",exact:true}).click();
  await expect(page.locator(".unified")).toBeVisible();
  await page.getByRole("button",{name:"Split",exact:true}).click();
  const file=page.locator(".file-row").filter({hasText:"auth.service.ts"});
  await file.getByTitle("Stage file").click();
  await page.getByRole("button",{name:/^Staged/}).click();
  await expect(page.locator(".file-row").filter({hasText:"auth.service.ts"})).toBeVisible();
  await page.getByLabel("Commit message").fill("Test commit");
  await page.getByRole("button",{name:/^Commit \d+ files?/}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".log-subject").first()).toHaveText("Test commit");
});

test("pencil opens merge editor and accepts a side",async({page})=>{
  await page.getByTitle("Edit and resolve conflict").click();
  const dialog=page.getByRole("dialog",{name:"Resolve merge conflict"});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Apply and mark resolved"})).toBeDisabled();
  await dialog.getByRole("button",{name:"Accept theirs"}).click();
  await dialog.getByRole("button",{name:"Apply and mark resolved"}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTitle("Edit and resolve conflict")).toHaveCount(0);
});

test("branch creation, checkout, history and action search",async({page})=>{
  await page.getByRole("button",{name:"Git log",exact:true}).click();
  await page.getByRole("group",{name:"Branch actions"}).getByRole("button",{name:"Create branch",exact:true}).click();
  const create=page.getByRole("dialog",{name:"Create branch"});
  await create.getByLabel("Branch name").fill("feature/test");
  await create.getByLabel("Check out branch after creating").check();
  await create.getByRole("button",{name:"Create branch",exact:true}).click();
  await expect(page.locator(".branch-browser").getByRole("button",{name:"feature/test",exact:true})).toHaveClass(/active-branch/);
  await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"Checkout",exact:true}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await expect(page.locator(".branch-browser").getByRole("button",{name:"main",exact:true})).toHaveClass(/active-branch/);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Search actions…").fill("View history");
  await page.getByRole("button",{name:"View history"}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
});

test("branch creation can leave the current branch checked out",async({page})=>{
  const currentBranch=page.getByRole("button",{name:"Browse current branch"});
  const originalBranch=await currentBranch.textContent();
  await page.getByRole("button",{name:"Git log",exact:true}).click();
  await page.getByRole("group",{name:"Branch actions"}).getByRole("button",{name:"Create branch",exact:true}).click();
  const create=page.getByRole("dialog",{name:"Create branch"});
  await create.getByLabel("Branch name").fill("feature/no-checkout");
  await create.getByRole("button",{name:"Create branch",exact:true}).click();
  await expect(currentBranch).toHaveText(originalBranch);
  await expect(page.locator(".branch-browser").getByRole("button",{name:"feature/no-checkout",exact:true})).toBeVisible();
});

test("cancel merge and collapse panels without changing state",async({page})=>{
  await page.getByTitle("Edit and resolve conflict").click();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(page.getByTitle("Edit and resolve conflict")).toBeVisible();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await page.getByTitle("Collapse sidebar").click();
  await page.getByRole("button",{name:"Expand sidebar"}).click();
  await expect(page.getByRole("region",{name:"Branches and tags"})).toBeVisible();
});

test("local changes uses the available workspace and keeps history accessible",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  const workspace=page.locator(".changes-workspace");
  await expect(workspace).toBeVisible();
  await expect(page.locator(".main-area>.history-panel")).toHaveCount(0);
  const bounds=await workspace.boundingBox();
  const main=await page.locator(".main-area").boundingBox();
  expect(Math.abs(bounds.y+bounds.height-main.y-main.height)).toBeLessThan(3);
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:/Local changes/}).click();
  await expect(workspace).toBeVisible();
});

test("Git log opens directly on the commit list",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
  await expect(page.getByRole("region",{name:"Reference history"}).locator(".log-table")).toBeVisible();
  await expect(page.getByText(/Commit history for/)).toHaveCount(0);
  await expect(page.locator(".main-area>.history-panel")).toHaveCount(0);
});
