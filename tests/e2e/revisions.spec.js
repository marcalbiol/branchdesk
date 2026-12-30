import {test, expect} from "@playwright/test";

test("inspect a commit and compare a branch",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  await expect(page.getByRole("region",{name:"Changed files"})).toBeVisible();
  await page.getByRole("button",{name:"Show Diff",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"File diff"}).locator(".split-diff")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Branches",exact:true}).click();
  await page.locator(".branch-browser").getByRole("button",{name:"main",exact:true}).click({button:"right"});
  await page.getByRole("menuitem",{name:"Compare with current"}).click();
  await expect(page.getByRole("heading",{name:"Compare branches"})).toBeVisible();
  await expect(page.locator(".revision-diff .split-diff")).toBeVisible();
  await page.getByRole("button",{name:"Back to branches"}).click();
  await expect(page.getByRole("heading",{name:"Branches"})).toBeVisible();
});
