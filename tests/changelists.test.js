import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {assignGroup,groupForFile,reconcileChangelists,removeGroup,saveGroup,unassignedGroup,worktreeChangelists} from "../src/changelists.js";

test("changelist assignment follows Git renames and prunes files whose changes disappear",()=>{
  const state=saveGroup(worktreeChangelists({},"A"),"task","Review");
  assert.throws(()=>saveGroup(state,"other"," review "),/already has/);
  const assigned=assignGroup(assignGroup(state,"old.txt","task"),"deleted.txt","task");
  const next=reconcileChangelists(assigned,[
    {path:"renamed.txt",old:"old.txt",index:"R",work:" "},
    {path:"deleted.txt",index:" ",work:"D"}
  ]);
  assert.equal(groupForFile(next,"old.txt"),unassignedGroup);
  assert.equal(groupForFile(next,"renamed.txt"),"task");
  assert.equal(groupForFile(next,"deleted.txt"),"task");
  assert.equal(groupForFile(worktreeChangelists({A:next},"B"),"renamed.txt"),unassignedGroup);
  assert.deepEqual(reconcileChangelists(next,[]).assignments,{});
});

test("group changes leave the index and working tree intact", t=>{
  const repo=mkdtempSync(join(tmpdir(),"branchdesk-changelist-"));
  t.after(()=>rmSync(repo,{recursive:true,force:true}));
  const git=(...args)=>execFileSync("git",args,{cwd:repo,encoding:"utf8"});
  git("init","-q");
  writeFileSync(join(repo,"staged.txt"),"staged\n");
  writeFileSync(join(repo,"untracked.txt"),"untracked\n");
  git("add","--","staged.txt");
  const snapshot=()=>[git("write-tree"),git("status","--porcelain=v1","-z")];
  const before=snapshot();
  let state=saveGroup(worktreeChangelists({},repo),"task","Task");
  state=assignGroup(assignGroup(state,"staged.txt","task"),"untracked.txt","task");
  state=saveGroup(state,"task","Renamed");
  assert.equal(groupForFile(state,"staged.txt"),"task");
  state=removeGroup(state,"task");
  assert.equal(groupForFile(state,"staged.txt"),unassignedGroup);
  assert.equal(groupForFile(state,"untracked.txt"),unassignedGroup);
  assert.deepEqual(snapshot(),before);
});
