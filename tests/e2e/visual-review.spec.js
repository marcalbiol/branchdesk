import {test, expect} from "@playwright/test";
import {mkdirSync} from "node:fs";
import path from "node:path";

test("capture the example workspace for visual review", async ({page}) => {
  test.skip(process.env.BRANCHDESK_CAPTURE_VISUAL !== "1", "Visual evidence is captured by validate:app.");
  const dir = path.resolve(".branchdesk/validation/screenshots");
  mkdirSync(dir, {recursive:true});
  await page.addInitScript(()=>{
    const alpha={name:"alpha",path:"/repos/alpha",branch:"main"};
    const beta={name:"beta",path:"/repos/beta",branch:"review"};
    localStorage.setItem("branchdesk.workspace",JSON.stringify({
      groups:[{id:"local",label:"Local repositories",projects:[alpha,beta]},
        {id:"custom:team",label:"Team",custom:true,projects:[beta]}],activeGroup:"",activePath:""
    }));
    localStorage.setItem("branchdesk.repos",JSON.stringify([beta.path,alpha.path]));
  });
  const switcher=page.getByRole("button",{name:"Switch project",exact:true});
  await page.setViewportSize({width:1440, height:900});
  await page.goto("/");
  await expect(page.locator(".app-shell")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".diff-scroll")).toBeVisible();
  await page.screenshot({path:path.join(dir, "dark.png"), animations:"disabled"});
  await switcher.click();
  await expect(page.getByRole("region",{name:"Recent projects"})).toBeVisible();
  await page.screenshot({path:path.join(dir,"selector-dark.png"),animations:"disabled"});
  await page.keyboard.press("Escape");
  await page.getByTitle("Settings").click();
  await page.getByLabel("Theme").selectOption("light");
  await page.getByRole("button", {name:"Done"}).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-theme", "light");
  await page.screenshot({path:path.join(dir, "light.png"), animations:"disabled"});
  await page.setViewportSize({width:900,height:620});
  await switcher.click();
  await expect(page.getByRole("region",{name:"Project selector"})).toBeVisible();
  await page.screenshot({path:path.join(dir,"selector-light-compact.png"),animations:"disabled"});
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:520, height:800});
  await page.getByTitle("Settings").click();
  await page.getByLabel("Theme").selectOption("dark");
  await page.getByRole("button", {name:"Done"}).click();
  await page.getByLabel("More Git actions").click();
  await expect(page.locator(".action-menu")).toBeVisible();
  await page.screenshot({path:path.join(dir, "narrow.png"), animations:"disabled"});
});
