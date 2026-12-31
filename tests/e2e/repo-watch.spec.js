import { test, expect } from "@playwright/test";

test("filesystem notices refresh only the required data and rescan after loss", async ({ page }) => {
  await page.addInitScript(() => {
    const path = "/repos/alpha";
    localStorage.setItem("branchdesk.workspace", JSON.stringify({
      groups: [{ id: "local", label: "Local", projects: [{ path, name: "alpha" }] }],
      activeGroup: "local", activePath: path
    }));
    localStorage.setItem("branchdesk.settings", JSON.stringify({ refreshSeconds: 300 }));
    window.calls = {};
    window.version = "first";
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = {
      transformCallback: handler => { window.notice = handler; return 1; },
      invoke: async (command, args) => {
        if (command === "plugin:event|listen") return 1;
        if (command === "watch_repository") { window.watchCount = (window.watchCount || 0) + 1; return; }
        if (command === "cancel_git_reads") return;
        if (command !== "git_request") throw Error(command);
        window.calls[args.action] = (window.calls[args.action] || 0) + 1;
        if (args.action === "log") return [];
        if (args.action === "content") return { original: "base", modified: window.version };
        const changes = [{ path: "file.txt", index: " ", work: "M", conflict: false }];
        if (args.action === "worktree_status") return { changes };
        return { path, name: "alpha", branch: "main", branches: ["main"], remotes: [], changes, historyKey: "1" };
      }
    };
  });
  await page.goto("/");
  await expect(page.locator(".diff-scroll")).toContainText("first");
  await page.waitForFunction(() => window.watchCount > 0);
  const statusBefore = await page.evaluate(() => window.calls.status || 0);
  const worktreeBefore = await page.evaluate(() => window.calls.worktree_status || 0);
  await page.evaluate(() => {
    window.version = "second";
    window.notice({ payload: { path: "/repos/alpha", kind: "worktree" } });
  });
  await expect(page.locator(".diff-scroll")).toContainText("second");
  expect(await page.evaluate(() => window.calls.worktree_status)).toBe(worktreeBefore + 1);
  expect(await page.evaluate(() => window.calls.status || 0)).toBe(statusBefore);
  await page.evaluate(() => {
    window.version = "third";
    window.notice({ payload: { path: "/repos/alpha", kind: "rescan" } });
  });
  await expect(page.locator(".diff-scroll")).toContainText("third");
  expect(await page.evaluate(() => window.calls.status)).toBe(statusBefore + 1);
  await expect.poll(() => page.evaluate(() => window.watchCount)).toBe(2);
});
