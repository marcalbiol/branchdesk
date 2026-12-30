import assert from "node:assert/strict";
import {fixture} from "./fixture.mjs";

await fixture(({local,git,remote,write})=>{
  const base=local("rev-parse","HEAD");
  assert.equal(local("status","--porcelain"),"M fixture.txt");
  local("switch","-c","topic");
  local("add","fixture.txt");
  assert.equal(local("show",":fixture.txt"),"edited");
  local("commit","-m","topic");
  local("switch","main");
  write("other");
  local("commit","-am","other");
  const head=local("rev-parse","HEAD");
  for(const command of ["merge","rebase"]){
    assert.throws(()=>local(command,"topic"));
    assert.equal(local("status","--porcelain"),"UU fixture.txt");
    local(command,"--abort");
    assert.equal(local("rev-parse","HEAD"),head);
    assert.equal(local("status","--porcelain"),"");
    assert.equal(local("show",":fixture.txt"),"other");
  }
  local("push","origin","topic:main");
  assert.throws(()=>local("push","origin","main"),/rejected/);
  local("fetch","origin");
  assert.equal(git("--git-dir",remote,"rev-parse","main"),local("rev-parse","topic"));
  assert.equal(local("merge-base","main","origin/main"),base);
  local("revert","--no-edit",head);
  local("merge","--no-edit","origin/main");
  local("push","origin","main");
  assert.equal(git("--git-dir",remote,"rev-parse","main"),local("rev-parse","HEAD"));
  assert.equal(local("status","--porcelain"),"");
},process.argv.includes("--online"));
console.log("Git fixture OK");
