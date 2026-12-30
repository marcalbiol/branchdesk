import {test,expect} from "@playwright/test";

test("commit menu opens revision and confirms reset without changing on cancel",async({page})=>{
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const row=page.locator(".log-row").first();
  await row.click({button:"right"});
  const menu=page.getByRole("menu");
  await page.getByTitle("Settings").count();
  await expect(menu.locator("..")).toHaveAttribute("data-theme","dark");
  await expect(menu.getByRole("menuitem",{name:"Show Repository at Revision"})).toBeVisible();
  await menu.getByRole("menuitem",{name:"Reset Current Branch to Here…"}).click();
  const dialog=page.getByRole("dialog",{name:"Reset current branch"});
  await expect(dialog).toContainText("recovery reference");
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await expect(row).toBeVisible();
  await row.click({button:"right"});
  await menu.getByRole("menuitem",{name:"Show Repository at Revision"}).click();
  const tree=page.getByRole("dialog",{name:"Repository at revision"});
  await expect(tree).toBeVisible();
  await tree.getByRole("button",{name:"Close"}).click();
});

test("commit menu follows the light theme",async({page})=>{
  await page.goto("/");
  await page.getByTitle("Settings").click();
  const settings=page.getByRole("dialog",{name:"Settings"});
  await settings.getByLabel("Theme").selectOption("light");
  await settings.getByRole("button",{name:"Done"}).click();
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log"}).click();
  await page.locator(".log-row").first().click({button:"right"});
  await expect(page.getByRole("menu")).toHaveCSS("background-color","rgb(255, 255, 255)");
});
