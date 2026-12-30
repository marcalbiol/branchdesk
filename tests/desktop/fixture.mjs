import {execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";

export async function fixture(run, online=false) {
  const root=mkdtempSync(join(tmpdir(),"branchdesk test "));
  const repo=join(root,"sample"), remote=join(root,"remote.git");
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(root,"empty"),
    GIT_ALLOW_PROTOCOL:"file",GIT_TERMINAL_PROMPT:"0",
    GIT_AUTHOR_DATE:"2025-01-01T00:00:00Z",GIT_COMMITTER_DATE:"2025-01-01T00:00:00Z"});
  const git=(...args)=>execFileSync("git",args,{cwd:root,env,encoding:"utf8",stdio:"pipe",timeout:60000}).trim();
  const local=(...args)=>git("-C",repo,...args);
  const write=text=>writeFileSync(join(repo,"fixture.txt"),text+"\n");
  try {
    git("init","--bare","-b","main",remote);
    git("init","-b","main",repo);
    for(const [key,value] of Object.entries({"user.name":"Fixture","user.email":"test@example.invalid",
      "commit.gpgSign":"false","core.autocrlf":"false","core.hooksPath":join(root,"no-hooks")}))
      local("config",key,value);
    if(online){
      const sha="149f2dc41f669b4e2ea6bee6241514b11a7497dc";
      env.GIT_ALLOW_PROTOCOL="https";
      local("fetch","https://github.com/marcalbiol/branchdesk.git",sha);
      env.GIT_ALLOW_PROTOCOL="file";
      assert.equal(local("rev-parse","FETCH_HEAD"),sha);
      local("reset","--hard",sha);
    }
    write("base");
    local("add","fixture.txt");
    local("commit","-m","base");
    local("remote","add","origin",remote);
    local("push","-u","origin","main");
    write("edited");
    await run({repo,remote,git,local,write});
  } finally { rmSync(root,{recursive:true,force:true,maxRetries:5}); }
}
