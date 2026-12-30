import {test, expect} from "@playwright/test";
import {mkdirSync} from "node:fs";
import path from "node:path";

test("capture the example workspace for visual review", async ({page}) => {
  test.skip(process.env.BRANCHDESK_CAPTURE_VISUAL !== "1", "Visual evidence is captured by validate:app.");
  const dir = path.resolve(".branchdesk/validation/screenshots");
  mkdirSync(dir, {recursive:true});
  await page.setViewportSize({width:1280, height:800});
  await page.goto("/");
  await expect(page.locator(".app-shell")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".diff-scroll")).toBeVisible();
  await page.screenshot({path:path.join(dir, "dark.png"), animations:"disabled"});
  await page.getByTitle("Settings").click();
  await page.getByLabel("Theme").selectOption("light");
  await page.getByRole("button", {name:"Done"}).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-theme", "light");
  await page.screenshot({path:path.join(dir, "light.png"), animations:"disabled"});
  await page.setViewportSize({width:520, height:800});
  await page.getByTitle("Settings").click();
  await page.getByLabel("Theme").selectOption("dark");
  await page.getByRole("button", {name:"Done"}).click();
  await page.getByLabel("More Git actions").click();
  await expect(page.locator(".action-menu")).toBeVisible();
  await page.screenshot({path:path.join(dir, "narrow.png"), animations:"disabled"});
});
