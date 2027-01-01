import {test,expect} from "@playwright/test";

test("project files expand, preview, refresh and hide in the example workspace",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  const tree=page.getByRole("tree",{name:"Project files"});
  const src=tree.getByRole("treeitem",{name:"src",exact:true});
  await expect(src).toHaveAttribute("aria-expanded","false");
  await src.focus();await page.keyboard.press("ArrowRight");
  await expect(src).toHaveAttribute("aria-expanded","true");
  await tree.getByRole("treeitem",{name:"services",exact:true}).click();
  const source=tree.getByRole("treeitem",{name:"auth.service.ts"});
  await expect(source.locator(".file-type-code")).toHaveText("TS");
  await tree.getByRole("treeitem",{name:"auth.service.ts"}).click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("AuthService",{timeout:20000});
  await page.getByTitle("Refresh files").click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("AuthService",{timeout:20000});
  await page.getByTitle("Close project files").click();
  await expect(tree).toHaveCount(0);
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("AuthService",{timeout:20000});
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(tree).toHaveCount(0);
});

test("the project tree folds by keyboard while keeping the open file and tree selection",async({page})=>{
  await page.setViewportSize({width:900,height:620});
  await page.goto("/");
  const navigation=page.getByRole("navigation",{name:"Workspace navigation"});
  await navigation.getByRole("button",{name:"Project files"}).click();
  await expect(page.locator(".sidebar")).toBeHidden();
  const tree=page.getByRole("tree",{name:"Project files"});
  await tree.getByRole("treeitem",{name:"src",exact:true}).click();
  await tree.getByRole("treeitem",{name:"services",exact:true}).click();
  const file=tree.getByRole("treeitem",{name:"auth.service.ts"});
  await file.click();
  const preview=page.locator(".monaco-editor .view-lines");
  await expect(preview).toContainText("AuthService",{timeout:20000});
  const treeToggle=page.getByRole("button",{name:"Project tree",exact:true});
  await treeToggle.press("Enter");
  await expect(treeToggle).toBeFocused();
  await expect(treeToggle).toHaveAttribute("aria-expanded","false");
  await expect(tree).toBeHidden();
  await expect(preview).toContainText("AuthService");
  await page.reload();
  await navigation.getByRole("button",{name:"Project files"}).click();
  await expect(tree).toBeHidden();
  await expect(preview).toContainText("AuthService",{timeout:20000});
  await treeToggle.press("Space");
  await expect(treeToggle).toHaveAttribute("aria-expanded","true");
  await expect(file).toHaveAttribute("aria-selected","true");
  await navigation.getByRole("button",{name:"Git log"}).click();
  await expect(page.locator(".sidebar")).toBeVisible();
});

test("file tree loads on demand and handles binary and inaccessible files",async({page})=>{
  await page.addInitScript(()=>{
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/repo";
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      if(args.action==="project_files"){
        if(args.arg==="src")return {entries:[{name:"binary.dat",path:"src/binary.dat",kind:"file"},
          {name:"locked.txt",path:"src/locked.txt",kind:"file"}],truncated:false};
        return {entries:[{name:"src",path:"src",kind:"directory"}],truncated:true};
      }
      if(args.action==="project_file_preview"){
        if(args.arg.endsWith("locked.txt"))throw Error("Access denied");
        return {binary:true,modified:""};
      }
      if(["log","tag_list","remote_list"].includes(args.action))return [];
      if(args.action==="content")return {original:"",modified:""};
      return {path:"/repo",name:"repo",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("repo");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  const tree=page.getByRole("tree",{name:"Project files"});
  await expect(tree.getByText("Directory limited to 2,000 entries.")).toBeVisible();
  await expect(tree.getByRole("treeitem",{name:"binary.dat"})).toHaveCount(0);
  await tree.getByRole("treeitem",{name:"src",exact:true}).click();
  await tree.getByRole("treeitem",{name:"binary.dat"}).click();
  await expect(page.getByText("Binary files cannot be previewed as text.")).toBeVisible();
  await tree.getByRole("treeitem",{name:"locked.txt"}).click();
  await expect(page.getByRole("alert")).toContainText("Access denied");
});

test("file tree selection is kept separate when switching projects",async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("branchdesk.settings",JSON.stringify({projectNavigation:"dropdown",refreshSeconds:0}));
    const paths=["/alpha","/beta"];
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return paths.shift();
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      const name=args.path?.split("/").pop();
      if(args.action==="project_files")return {entries:[{name:name+".txt",path:name+".txt",kind:"file"}],truncated:false};
      if(args.action==="project_file_preview")return {modified:name+" contents"};
      if(["log","tag_list","remote_list"].includes(args.action))return [];
      if(args.action==="content")return {original:"",modified:""};
      return {path:args.path,name,branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  async function openRepo(){
    await page.getByRole("button",{name:/Search actions/}).click();
    await page.locator(".palette").getByRole("button",{name:"Open repository",exact:true}).click();
  }
  const project=page.locator(".project-switcher .project-select-trigger");
  await openRepo();await expect(project).toHaveText("alpha");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await page.getByRole("treeitem",{name:"alpha.txt"}).click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("alpha contents",{timeout:20000});
  await openRepo();await expect(project).toHaveText("beta");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(page.getByText("Select a file to preview it.")).toBeVisible();
  await page.locator(".project-select-trigger").click();
  await page.getByRole("region",{name:"Recent projects"}).getByText("alpha",{exact:true}).click();
  await expect(project).toHaveText("alpha");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("alpha contents",{timeout:20000});
});

test("editing supports undo, redo, explicit save and external-change errors",async({page})=>{
  await page.addInitScript(()=>{
    let content="const value = 1;";
    window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
      if(cmd==="plugin:dialog|open")return "/editor";
      if(cmd!=="git_request")throw Error("Unexpected "+cmd);
      if(args.action==="project_files")return {entries:[{name:"file.js",path:"file.js",kind:"file"}],truncated:false};
      if(args.action==="project_file_preview")return {modified:content};
      if(args.action==="project_file_save"){
        const data=JSON.parse(args.value);
        if(window.forceConflict||data.original!==content)throw Error("File changed on disk. Reload it before saving.");
        content=data.text;window.savedContent=content;return true;
      }
      if(["log","tag_list","remote_list"].includes(args.action))return [];
      if(args.action==="content")return {original:"",modified:""};
      return {path:"/editor",name:"editor",branch:"main",branches:["main"],remotes:[],remoteDetails:[],changes:[]};
    }};
  });
  await page.goto("/");
  await page.locator(".project-switcher .project-select-trigger").click();await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".project-switcher .project-select-trigger")).toContainText("editor");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await page.getByRole("treeitem",{name:"file.js"}).click();
  const editor=page.locator(".monaco-editor .inputarea");
  await expect(editor).toBeAttached({timeout:20000});
  await page.locator(".monaco-editor .view-lines").click();await page.keyboard.press("Control+End");
  await page.keyboard.press("ArrowLeft");await page.keyboard.press("Shift+ArrowLeft");await page.keyboard.press("2");
  const save=page.getByRole("button",{name:"Save",exact:true});
  await expect(save).toBeEnabled();
  await page.getByRole("button",{name:"Undo",exact:true}).click();
  await expect(save).toBeDisabled();
  await page.getByRole("button",{name:"Redo",exact:true}).click();await expect(save).toBeEnabled();
  await editor.focus();await page.keyboard.press("Control+f");
  await expect(page.getByRole("textbox",{name:"Find",exact:true})).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Replace in file"}).click();
  await page.getByRole("textbox",{name:"Find",exact:true}).fill("2");
  await page.getByRole("textbox",{name:"Replace",exact:true}).fill("3");
  await page.getByRole("button",{name:/^Replace All/}).click();
  await page.keyboard.press("Escape");
  await page.evaluate(()=>window.forceConflict=true);await save.click();
  await expect(page.getByText(/File changed on disk/)).toBeVisible();
  await page.evaluate(()=>window.forceConflict=false);await save.click();await expect(save).toBeDisabled();
  expect(await page.evaluate(()=>window.savedContent)).toBe("const value = 3;");
});
