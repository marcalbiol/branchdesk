import {test, expect} from "@playwright/test";

test("inspect a commit and compare a branch",async({page})=>{
  await page.goto("/");
  await page.getByRole("complementary").getByRole("button",{name:"Git log",exact:true}).click();
  await expect(page.locator(".revision-inspector .panel-title")).toContainText("Commit changes");
  await expect(page.locator(".revision-diff .split-diff")).toBeVisible();
  await page.getByRole("button",{name:"Branches",exact:true}).click();
  await page.locator(".branch-card").filter({hasText:"main"}).getByRole("button",{name:"Compare"}).click();
  await expect(page.getByRole("heading",{name:"Compare branches"})).toBeVisible();
  await expect(page.locator(".revision-diff .split-diff")).toBeVisible();
  await page.getByRole("button",{name:"Back to branches"}).click();
  await expect(page.getByRole("heading",{name:"Branches"})).toBeVisible();
});
