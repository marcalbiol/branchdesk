import test from "node:test";
import assert from "node:assert/strict";
import {remoteGroup,registerProject,saveContext,removeProject,EMPTY_WORKSPACE,fetchIntervalMs,
  saveCustomWorkspace,removeCustomWorkspace,workspaceProject,workspaceName,updateProjectStatus} from "../src/workspace.js";

test("groups SSH and HTTPS by namespace without storing credentials",()=>{
  assert.deepEqual(remoteGroup("git@github.com:team/project.git"),{id:"github.com/team",label:"github.com/team"});
  assert.deepEqual(remoteGroup("https://user:secret@github.com/team/project.git?token=secret"),remoteGroup("git@github.com:team/project.git"));
  assert.equal(remoteGroup("file:///tmp/project"),null);
  assert.equal(remoteGroup("ext::command"),null);
});
test("projects can belong to multiple remotes and retain their context",()=>{
  const repo={path:"/a",name:"a",remoteDetails:[{url:"https://github.com/team/a.git"},{url:"git@gitlab.com:team/a.git"}]};
  let w=registerProject(EMPTY_WORKSPACE,repo);
  assert.equal(w.groups.length,2);
  w=saveContext(w,"/a",{page:"history",message:"draft"});
  w=registerProject(w,{path:"/b",name:"b",remoteDetails:[{url:"https://github.com/team/b.git"}]});
  assert.equal(w.groups.find(g=>g.id==="github.com/team").projects.length,2);
  w=registerProject(w,repo);
  assert.equal(w.groups[0].projects.find(p=>p.path==="/a").context.message,"draft");
  w=removeProject(w,"/a");
  assert.equal(w.groups.length,1);
});
test("local repositories have a workspace without a remote",()=>{
  const w=registerProject(EMPTY_WORKSPACE,{path:"/local",name:"local"});
  assert.equal(w.activeGroup,"local");
  assert.equal(w.activePath,"/local");
});
test("custom workspaces persist membership and remember their last worktrees independently",()=>{
  const [github,bitbucket,forgejo]=["github.com","bitbucket.org","forgejo.local"].map((host,i)=>({
    path:`/repos/${i}/project`,name:"project",branch:`branch-${i}`,remoteDetails:[{url:`https://${host}/team/project.git`}]
  }));
  let w=[github,bitbucket,forgejo].reduce((workspace,repo)=>registerProject(workspace,repo),EMPTY_WORKSPACE);
  w=saveCustomWorkspace(w,{id:"custom:work",label:"  Work  ",color:"teal",favorite:true,paths:[github.path,bitbucket.path,forgejo.path,"/missing",github.path]});
  w=saveCustomWorkspace(w,{id:"custom:client",label:"Client / A",color:"purple",paths:[github.path,bitbucket.path]});
  assert.equal(w.groups.length,5);
  assert.equal(workspaceName(w.groups.at(-1)),"Client / A");
  assert.equal(w.groups.find(g=>g.id==="custom:work").projects.length,3);
  w=registerProject(w,github,"custom:work");
  assert.equal(w.activeGroup,"custom:work");
  w=saveContext(w,github.path,{message:"github draft"});
  w=registerProject(w,bitbucket,"custom:client");
  w=saveContext(w,bitbucket.path,{message:"bitbucket draft"});
  w=JSON.parse(JSON.stringify(w));
  assert.equal(workspaceProject(w,"custom:work").context.message,"github draft");
  assert.equal(workspaceProject(w,"custom:client").context.message,"bitbucket draft");
  w=registerProject(w,{...github,remoteDetails:[]},"custom:work");
  assert.equal(w.groups.find(g=>g.id==="custom:client").projects.length,2);
  w=removeCustomWorkspace(w,"custom:work");
  assert.equal(w.activeGroup,"local");
  assert.equal(w.activePath,github.path);
  w=removeProject(w,github.path);
  assert.equal(w.groups.some(g=>g.projects.some(p=>p.path===github.path)),false);
  w=removeProject(w,bitbucket.path);
  assert.equal(w.groups.find(g=>g.id==="custom:client").projects.length,0);
});
test("workspace status is updated by worktree path without recording private Git data",()=>{
  const first={path:"/first/project",name:"project",branch:"main",changes:[],syncStatus:{state:"no_upstream"},inProgress:""};
  const second={...first,path:"/second/project",branch:"topic"};
  let w=registerProject(registerProject(EMPTY_WORKSPACE,first),second);
  w=saveCustomWorkspace(w,{id:"custom:work",label:"Work",paths:[first.path,second.path]});
  w=updateProjectStatus(w,{...first,changes:[{path:"secret",conflict:true}],inProgress:"merge",syncStatus:{state:"tracking",upstream:"origin/main"}},123);
  const [a,b]=w.groups.find(g=>g.id==="custom:work").projects;
  assert.deepEqual(a.status,{branch:"main",upstream:"origin/main",syncState:"tracking",count:1,conflicts:1,operation:"merge",updatedAt:123});
  assert.equal(b.status.branch,"topic");
  assert.equal(b.status.count,0);
  assert.equal(JSON.stringify(w).includes("secret"),false);
  w=updateProjectStatus(w,{path:first.path,changes:[]},321,true);
  const refreshed=w.groups.find(g=>g.id==="custom:work").projects[0].status;
  assert.deepEqual(refreshed,{...a.status,count:0,conflicts:0,changesUpdatedAt:321});
});
test("auto-fetch is opt-in and rejects invalid intervals",()=>{
  assert.equal(fetchIntervalMs({autoFetch:false,autoFetchMinutes:5}),0);
  assert.equal(fetchIntervalMs({autoFetch:true,autoFetchMinutes:12}),720000);
  for(const minutes of ["",0,-1,1441,Infinity,"bad"])
    assert.equal(fetchIntervalMs({autoFetch:true,autoFetchMinutes:minutes}),0);
});

test("summary cache is bounded, path-specific and excludes private data",async()=>{
  const {rememberSummary}=await import("../src/workspace.js");
  const cache=new Map();
  const put=(path,branch)=>rememberSummary(cache,{
    name:"shared",path,branch,changes:[{path:"private"}],remoteDetails:[{url:"secret"}]
  });
  for(let i=0;i<8;i++)put("/trees/"+i,"main");
  put("/trees/0","updated");
  put("/trees/8","other");
  assert.equal(cache.size,8);
  assert.equal(cache.has("/trees/1"),false);
  assert.deepEqual(cache.get("/trees/0"),{name:"shared",branch:"updated",count:1});
  assert.equal(cache.get("/trees/8").branch,"other");
});

test("persisted summaries are versioned, bounded and contain only display metadata",async()=>{
  const {decodeSummaryCache,encodeSummaryCache}=await import("../src/workspace.js");
  const entries=Array.from({length:10},(_,i)=>["/repo/"+i,{name:"repo",branch:"main",count:i,secret:"omit"}]);
  const cache=decodeSummaryCache({version:1,entries});
  assert.equal(cache.size,8);
  assert.deepEqual(encodeSummaryCache(cache).entries[0],["/repo/2",{name:"repo",branch:"main",count:2}]);
  assert.equal(decodeSummaryCache({version:2,entries}).size,0);
  assert.equal(decodeSummaryCache({version:1,entries:[["bad",{count:-1}]]}).size,0);
});
