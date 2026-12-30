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
  await tree.getByRole("treeitem",{name:"auth.service.ts"}).click();
  await expect(page.locator(".project-file-code")).toContainText("class AuthService");
  await page.getByTitle("Refresh files").click();
  await expect(page.locator(".project-file-code")).toContainText("class AuthService");
  await page.getByTitle("Close project files").click();
  await expect(tree).toHaveCount(0);
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(page.locator(".project-file-code")).toContainText("class AuthService");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(tree).toHaveCount(0);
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
  await page.locator(".repo-picker").click();await page.getByRole("button",{name:"Open repository…"}).click();
  await expect(page.locator(".repo-picker")).toContainText("repo");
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
    await page.locator(".repo-picker").click();await page.getByRole("button",{name:"Open repository…"}).click();
  }
  await openRepo();await expect(page.locator(".repo-picker")).toContainText("alpha");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await page.getByRole("treeitem",{name:"alpha.txt"}).click();
  await expect(page.locator(".project-file-code")).toContainText("alpha contents");
  await openRepo();await expect(page.locator(".repo-picker")).toContainText("beta");
  await page.getByRole("button",{name:"Project files",exact:true}).click();
  await expect(page.getByText("Select a file to preview it.")).toBeVisible();
  await page.locator(".project-section").getByRole("button",{name:"alpha",exact:true}).click();
  await expect(page.locator(".repo-picker")).toContainText("alpha");
  await expect(page.locator(".project-file-code")).toContainText("alpha contents");
});
