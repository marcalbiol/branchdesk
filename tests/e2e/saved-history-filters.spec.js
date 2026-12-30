import {test,expect} from "@playwright/test";

test("saved history filters survive reload and can be changed independently",async({page})=>{
  await page.goto("/");
  const nav=page.getByRole("navigation",{name:"Workspace navigation"});
  await nav.getByRole("button",{name:"Git log"}).click();
  await page.getByLabel("Search commit history").fill("auth");
  await page.getByText("Saved filters",{exact:true}).click();
  await page.getByRole("button",{name:"Save current filters"}).click();
  await page.getByLabel("Filter name").fill("Authentication");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.reload();await nav.getByRole("button",{name:"Git log"}).click();
  await page.getByText("Saved filters",{exact:true}).click();
  await page.getByRole("button",{name:"Authentication",exact:true}).click();
  await expect(page.getByLabel("Search commit history")).toHaveValue("auth");
  await page.getByText("Saved filters",{exact:true}).click();
  await page.getByRole("button",{name:"Rename"}).click();
  await page.getByLabel("Filter name").fill("Review");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByRole("button",{name:"Delete"}).click();
  await expect(page.getByRole("button",{name:"Review",exact:true})).toHaveCount(0);
});
