import {test, expect} from "@playwright/test";

test("select changed lines in the diff",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Select lines"}).click();
  const dialog=page.getByRole("dialog",{name:"Select changed lines"});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Stage selected"})).toBeDisabled();
  await dialog.locator(".hunk-header input").first().check();
  await dialog.getByRole("button",{name:"Stage selected"}).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button",{name:/^Staged/}).click();
  await expect(page.locator(".file-row").filter({hasText:"auth.service.ts"})).toBeVisible();
});
