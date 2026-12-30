import test from "node:test";
import assert from "node:assert/strict";
import {remoteGroup,registerProject,saveContext,removeProject,EMPTY_WORKSPACE} from "../src/workspace.js";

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
