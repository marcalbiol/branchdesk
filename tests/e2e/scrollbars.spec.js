import {test, expect} from "@playwright/test";

test("change list and diff scrollbars follow the active theme", async ({page}) => {
  await page.addInitScript(() => {
    const path = "/repos/scrollbars";
    localStorage.setItem("branchdesk.workspace", JSON.stringify({groups:[], activeGroup:"", activePath:path}));
    window.__TAURI_INTERNALS__ = {invoke: async (cmd, args) => {
      if (cmd !== "git_request") throw Error(cmd);
      if (args.action === "log") return [];
      if (args.action === "content") return {original:"old\n".repeat(200), modified:"new\n".repeat(200)};
      return {path, name:"scrollbars", branch:"main", branches:["main"], remotes:[],
        changes:Array.from({length:80}, (_, i) => ({path:`file-${i}.txt`, index:" ", work:"M"}))};
    }};
  });
  await page.goto("/");
  const panels = [page.locator(".file-list"), page.locator(".diff-scroll")];
  for (const [theme, color] of [["dark", "rgb(80, 85, 99)"], ["light", "rgb(160, 166, 181)"]]) {
    if (theme === "light") {
      await page.getByTitle("Settings").click();
      await page.getByLabel("Theme").selectOption("light");
      await page.getByRole("button", {name:"Done"}).click();
    }
    await page.mouse.move(0, 0);
    for (const panel of panels) {
      await expect(panel).toBeVisible();
      await expect.poll(() => panel.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe("thin");
      await expect.poll(() => panel.evaluate(el => getComputedStyle(el).scrollbarColor)).toContain(color);
      expect(await panel.evaluate(el => {
        el.scrollTop = 100;
        return el.scrollTop;
      })).toBeGreaterThan(0);
    }
  }
});
