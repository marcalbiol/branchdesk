import {test, expect} from "@playwright/test";

test("toolbar offers operations while navigation stays in the sidebar", async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  const sidebar = page.getByRole("navigation", {name:"Workspace navigation"});
  await expect(bar.getByRole("button", {name:"Manage branches"})).toHaveCount(0);
  await expect(bar.getByRole("button", {name:"Browse history"})).toHaveCount(0);
  await sidebar.getByRole("button", {name:"Branches", exact:true}).click();
  await expect(page.getByRole("heading", {name:"Branches"})).toBeVisible();
  await bar.getByRole("button", {name:"New branch"}).click();
  await expect(page.getByPlaceholder("New branch name")).toBeFocused();
  await bar.getByRole("button", {name:"Commit", exact:true}).click();
  await expect(page.getByLabel("Commit message")).toBeFocused();
  await expect(bar.getByRole("button", {name:"Stage all changes"})).toBeDisabled();
  await page.getByRole("button", {name:/^Unstaged/}).click();
  await page.getByTitle("Edit and resolve conflict").click();
  await page.getByRole("button", {name:"Accept yours"}).click();
  await page.getByRole("button", {name:"Apply and mark resolved"}).click();
  await bar.getByRole("button", {name:"Stage all changes"}).click();
  await expect(page.getByRole("button", {name:/^Staged/})).toContainText(/[1-9]/);
  await bar.getByRole("button", {name:"Unstage all"}).click();
  await expect(page.getByRole("button", {name:/^Staged/})).toContainText("0");
});

test("stash and comparison open the requested workflow", async ({page}) => {
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  await bar.getByLabel("More Git actions").click();
  const compare = bar.getByLabel("Compare branch");
  const option = await compare.locator("option").nth(1).getAttribute("value");
  await compare.selectOption(option);
  await expect(page.getByRole("heading", {name:"Compare branches"})).toBeVisible();
  // Resolve the example conflict before offering to stash the remaining changes.
  await bar.getByLabel("More Git actions").click();
  await bar.getByRole("button", {name:/Resolve conflict/}).click();
  await page.getByRole("button", {name:"Accept yours"}).click();
  await page.getByRole("button", {name:"Apply and mark resolved"}).click();
  await bar.getByRole("button", {name:"Stash changes"}).click();
  await expect(page.getByRole("dialog")).toContainText("Create stash");
  await page.getByRole("button", {name:"Cancel"}).click();
});

test("narrow toolbar keeps actions available in More", async ({page}) => {
  await page.setViewportSize({width:520, height:800});
  await page.goto("/");
  const bar = page.getByRole("navigation", {name:"Git actions"});
  await expect(bar.getByRole("button", {name:"New branch"})).toHaveCount(0);
  await bar.getByLabel("More Git actions").click();
  await bar.getByRole("button", {name:/New branch/}).click();
  await expect(page.getByPlaceholder("New branch name")).toBeFocused();
});
