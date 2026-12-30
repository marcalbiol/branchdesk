import {test, expect} from "@playwright/test";

test("top actions guide navigation and staging", async ({page})=>{
  await page.goto("/");
  const bar=page.getByRole("navigation",{name:"Git actions"});
  await expect(bar).toBeVisible();
  await bar.getByRole("button",{name:"Manage branches"}).click();
  await expect(page.getByRole("heading",{name:"Branches"})).toBeVisible();
  await bar.getByRole("button",{name:"Commit",exact:true}).click();
  await expect(page.getByLabel("Commit message")).toBeFocused();
  await bar.getByText("More",{exact:true}).click();
  await expect(bar.getByRole("button",{name:/Stage all changes/})).toBeDisabled();
  await page.getByRole("button",{name:/^Unstaged/}).click();
  await page.getByTitle("Edit and resolve conflict").click();
  await page.getByRole("button",{name:"Accept yours"}).click();
  await page.getByRole("button",{name:"Apply and mark resolved"}).click();
  await bar.getByText("More",{exact:true}).click();
  await bar.getByRole("button",{name:/Stage all changes/}).click();
  await expect(page.getByRole("button",{name:/^Staged/})).toContainText(/[1-9]/);
  await bar.getByText("More",{exact:true}).click();
  await bar.getByRole("button",{name:/Unstage all/}).click();
  await expect(page.getByRole("button",{name:/^Staged/})).toContainText("0");
});
