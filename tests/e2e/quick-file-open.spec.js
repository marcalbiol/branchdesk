import {test,expect} from "@playwright/test";

test("quick open searches paths, protects secrets and opens the selected file",async({page})=>{
  await page.addInitScript(()=>{
    window.searches=[];window.previews=[];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/fixture";
      if(cmd!=="git_request")throw Error(cmd);
      if(args.action==="log")return [];
      if(args.action==="project_files")return {entries:[],truncated:false};
      if(args.action==="project_file_search"){
        window.searches.push([args.arg,args.value]);
        const files=[{path:"src/alpha.ts",name:"alpha.ts"},{path:".env",name:".env",sensitive:true},
          {path:"node_modules/pkg.ts",name:"pkg.ts"}];
        return {entries:files.filter(f=>f.path.includes(args.arg)&&(args.value==="show-hidden"||!f.path.startsWith("node_modules/"))),limited:false};
      }
      if(args.action==="project_file_preview"){window.previews.push(args.arg);return {modified:"const alpha = 1;"};}
      return {path:"/fixture",name:"fixture",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();
  await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("fixture");
  await page.keyboard.press("Control+p");
  const dialog=page.getByRole("dialog",{name:"Quick open file"}),input=dialog.getByLabel("Search file name or path");
  await expect(input).toBeFocused();
  await input.fill(".env");
  await expect(dialog.getByRole("option")).toContainText(".env");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("credentials");
  expect(await page.evaluate(()=>window.previews)).toEqual([]);
  await page.getByTitle("Quick open file (Ctrl+P)").click();
  await input.fill("alpha");
  await expect(dialog.getByRole("option")).toContainText("src/alpha.ts");
  await page.keyboard.press("Enter");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("const alpha");
  await expect.poll(()=>page.evaluate(()=>window.previews)).toEqual(["src/alpha.ts"]);
  await page.keyboard.press("Control+p");
  await input.fill("pkg");
  await expect(dialog.getByText("No matching files.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTitle("Show hidden heavy folders").click();
  await page.getByTitle("Quick open file (Ctrl+P)").click();
  await input.fill("pkg");
  await expect(dialog.getByRole("option")).toContainText("node_modules/pkg.ts");
  expect(await page.evaluate(()=>window.searches.at(-1))).toEqual(["pkg","show-hidden"]);
});
