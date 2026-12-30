import {test, expect} from "@playwright/test";

test("history changes require confirmation",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Undo last"}).click();
  await expect(page.getByRole("dialog",{name:"Confirm history operation"})).toContainText("keep its changes staged");
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:"Amend",exact:true}).click();
  await expect(page.getByRole("button",{name:"Confirm",exact:true})).toBeDisabled();
  await page.getByPlaceholder("New commit message").fill("Updated message");
  await expect(page.getByRole("button",{name:"Confirm",exact:true})).toBeEnabled();
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await page.getByRole("button",{name:"Cherry-pick"}).click();
  await expect(page.getByRole("dialog",{name:"Confirm history operation"})).toBeVisible();
  await page.getByRole("button",{name:"Cancel"}).click();
});
