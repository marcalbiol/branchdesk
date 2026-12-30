import {test,expect} from "@playwright/test";

test("named layouts restore navigation and panel docking",async({page})=>{
  await page.goto("/");
  const arrange=page.getByRole("button",{name:"Arrange workspace"});
  await arrange.click();
  const menu=page.getByRole("dialog",{name:"Arrange workspace"});
  await menu.getByRole("button",{name:"Save current layout"}).click();
  await menu.getByLabel("Layout name").fill("Review");
  await menu.getByRole("button",{name:"Save",exact:true}).click();
  await menu.getByRole("button",{name:"Move Git log up"}).click();
  await menu.getByRole("button",{name:"Review",exact:true}).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Float Changed files"}).click();
  await expect(page.getByRole("button",{name:"Dock Changed files"})).toBeVisible();
  await arrange.click();
  await menu.getByRole("button",{name:"Review",exact:true}).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"Float Changed files"})).toBeVisible();
  await page.reload();await arrange.click();
  await menu.getByRole("button",{name:"Rename"}).click();
  await menu.getByLabel("Layout name").fill("Review renamed");
  await menu.getByRole("button",{name:"Save",exact:true}).click();
  await menu.getByRole("button",{name:"Delete"}).click();
  await expect(menu.getByRole("button",{name:"Review renamed"})).toHaveCount(0);
});
