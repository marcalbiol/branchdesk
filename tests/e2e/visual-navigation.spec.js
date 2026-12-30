import {test,expect} from "@playwright/test";

test("rail and title context navigate and retain visible change indicators",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/");
  const rail=page.getByRole("navigation",{name:"Workspace navigation"});
  const changes=rail.getByRole("button",{name:"Local changes"});
  await expect(changes.locator(".rail-badge")).toBeVisible();
  await expect(changes).toHaveAttribute("aria-current","page");
  await page.getByRole("button",{name:"Collapse sidebar"}).click();
  await rail.getByRole("button",{name:"Git log"}).click();
  await expect(page.getByRole("heading",{name:"Git log"})).toBeVisible();
  await page.getByRole("button",{name:"Browse current branch"}).click();
  await expect(page.getByRole("heading",{name:"Branches"})).toBeVisible();
  await page.getByRole("button",{name:"Review changed files"}).click();
  await expect(changes).toHaveAttribute("aria-current","page");
  await rail.getByRole("button",{name:"Navigation labels"}).click();
  await expect(rail.locator(".navigation-labels")).toBeVisible();
});

test("file tree shows Git status on files and parent folders",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  const tree=page.getByRole("tree",{name:"Project files"});
  const src=tree.getByRole("treeitem",{name:"src",exact:true});
  await expect(src.locator(".file-tree-status")).toBeVisible();
  await src.click();
  await tree.getByRole("treeitem",{name:"services",exact:true}).click();
  const file=tree.getByRole("treeitem",{name:"auth.service.ts",exact:true});
  await expect(file).toHaveAttribute("aria-description","Modified");
  await expect(file.locator(".file-tree-status")).toHaveText("M");
});

test("narrow windows start with the sidebar collapsed and can expand it",async({page})=>{
  await page.setViewportSize({width:520,height:800});
  await page.goto("/");
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.getByRole("button",{name:"Expand sidebar"}).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.getByRole("button",{name:"Collapse sidebar"}).click();
  await expect(page.locator(".sidebar")).toBeHidden();
  await expect(page.getByRole("navigation",{name:"Workspace navigation"})).toBeVisible();
});
