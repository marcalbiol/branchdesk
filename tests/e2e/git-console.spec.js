import {test, expect} from "@playwright/test";

test("Git console preserves history filters and isolates repository output", async ({page}) => {
  await page.addInitScript(() => {
    const path = "C:/repos/a";
    localStorage.setItem("branchdesk.repos", JSON.stringify([path, "C:/repos/b"]));
    localStorage.setItem("branchdesk.workspace", JSON.stringify({groups:[], activeGroup:"", activePath:path}));
    window.consoleRows = [
      {id:1, time:Date.now(), repo:"C:\\repos\\a", command:"git commit", success:true, output:"Committed"},
      {id:2, time:Date.now(), repo:"C:/repos/b", command:"git push", success:false, output:"Rejected"}
    ];
    Object.defineProperty(navigator, "clipboard", {value:{writeText:async text=>{window.copied=text;}}});
    window.__TAURI_INTERNALS__ = {invoke:async (cmd, args) => {
      if (cmd === "git_console_probe") return;
      if (cmd === "git_console_entries") return window.consoleRows;
      if (cmd === "clear_git_console") {
        window.consoleRows = window.consoleRows.filter(row=>row.repo !== args.repo);
        return;
      }
      if (cmd === "git_request") {
        if (args.action === "log") return [{hash:"abc", parents:"", subject:"Initial", author:"Fixture", date:"today"}];
        if (args.action === "history_search") return [{hash:"abc", parents:"", subject:"Initial", author:"Fixture", date:"today"}];
        return {path:args.path, name:args.path.split("/").pop(), branch:"main", branches:["main"], remotes:[], remoteDetails:[], changes:[]};
      }
      throw Error(cmd);
    }};
  });
  await page.goto("/");
  await page.getByRole("navigation", {name:"Workspace navigation"}).getByRole("button", {name:"Git log", exact:true}).click();
  await page.getByLabel("Search commit history").fill("Initial");
  await page.getByRole("button", {name:"Console", exact:true}).click();
  const output = page.getByLabel("Git console output");
  await expect(output).toHaveValue(/git commit[\s\S]*Committed/);
  await expect(output).not.toHaveValue(/Rejected/);
  await page.getByRole("button", {name:"Copy console"}).click();
  expect(await page.evaluate(()=>window.copied)).toContain("git commit");
  await page.getByRole("button", {name:"Clear console"}).click();
  await expect(output).toHaveValue("");
  expect(await page.evaluate(()=>window.consoleRows.length)).toBe(1);
  await page.getByRole("button", {name:"Log", exact:true}).click();
  await expect(page.getByLabel("Search commit history")).toHaveValue("Initial");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByRole("button", {name:"b", exact:true}).click();
  await page.getByRole("navigation", {name:"Workspace navigation"}).getByRole("button", {name:"Git log", exact:true}).click();
  await page.getByRole("button", {name:"Console", exact:true}).click();
  await expect(page.getByLabel("Git console output")).toHaveValue(/git push[\s\S]*Rejected/);
});

test("switching to console preserves the history selection and scroll position", async ({page}) => {
  await page.addInitScript(() => {
    const path = "/repos/history";
    localStorage.setItem("branchdesk.workspace", JSON.stringify({groups:[], activeGroup:"", activePath:path}));
    const commits = Array.from({length:100}, (_,i)=>({hash:"hash"+i, parents:i<99?"hash"+(i+1):"", subject:"Commit "+i, author:"Fixture", date:"today"}));
    window.__TAURI_INTERNALS__ = {invoke:async (cmd,args) => {
      if (cmd === "git_console_probe") return;
      if (cmd === "git_console_entries") return [];
      if (cmd === "git_request") {
        if (args.action === "log") return commits;
        if (args.action === "revision_files") return {base:"",target:args.arg,files:[]};
        return {path,name:"history",branch:"main",branches:["main"],remotes:[],changes:[]};
      }
      throw Error(cmd);
    }};
  });
  await page.goto("/");
  await page.getByRole("navigation",{name:"Workspace navigation"}).getByRole("button",{name:"Git log",exact:true}).click();
  const list = page.locator(".history-virtual");
  await list.evaluate(el=>{el.scrollTop=1800;});
  const row = list.getByRole("button",{name:/Commit 65 /});
  await row.click();
  const before = await list.evaluate(el=>el.scrollTop);
  await page.getByRole("button",{name:"Console",exact:true}).click();
  await page.getByRole("button",{name:"Log",exact:true}).click();
  await expect(row).toHaveAttribute("aria-pressed","true");
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(before);
});
