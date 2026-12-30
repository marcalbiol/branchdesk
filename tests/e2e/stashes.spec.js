import {test, expect} from "@playwright/test";

test("create, inspect and confirm removal of a stash",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Stashes",exact:true}).click();
  await page.getByRole("button",{name:"Create stash"}).click();
  await page.getByPlaceholder("Stash message").fill("Work in progress");
  await page.getByRole("checkbox",{name:"Include untracked files"}).check();
  await page.getByRole("dialog").getByRole("button",{name:"Create stash"}).click();
  await expect(page.locator(".stash-preview")).toContainText("Work in progress");
  await page.getByRole("button",{name:"Drop",exact:true}).click();
  await page.getByRole("button",{name:"Cancel"}).click();
  await expect(page.locator(".stash-preview")).toBeVisible();
  await page.getByRole("button",{name:"Drop",exact:true}).click();
  await page.getByRole("button",{name:"Confirm drop"}).click();
  await expect(page.getByText("No stashes in this repository.")).toBeVisible();
});
