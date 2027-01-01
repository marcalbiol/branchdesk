import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseWorktrees,loadWorkspace} from '../bin/branchdesk.mjs';

const cli=fileURLToPath(new URL('../bin/branchdesk.mjs',import.meta.url));
test('worktree parsing retains spaces and detached state',()=>{
  assert.deepEqual(parseWorktrees('worktree /a b\0HEAD abc\0detached\0\0'),
    [{path:'/a b',head:'abc',branch:'',locked:false}]);
});
test('workspace commands inspect a disposable repository and require explicit launch',()=>{
  const tmp=mkdtempSync(path.join(os.tmpdir(),'branchdesk-cli-')),repo=path.join(tmp,'repo');
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{stdio:'pipe'});
  try{
    mkdirSync(repo);git('init','-b','main');git('config','user.name','Test');git('config','user.email','test@example.invalid');
    writeFileSync(path.join(repo,'a.txt'),'base\n');git('add','.');git('commit','-m','base');
    writeFileSync(path.join(repo,'a.txt'),'changed\n');
    const manifest=path.join(tmp,'workspace.json');
    writeFileSync(manifest,JSON.stringify({projects:[{name:'example',path:'repo',profiles:[{name:'build'}]}]}));
    const run=(...args)=>spawnSync(process.execPath,[cli,'--workspace',manifest,...args],{encoding:'utf8'});
    assert.equal(loadWorkspace(manifest)[0].name,'example');
    assert.equal(JSON.parse(run('worktree','list','example').stdout)[0].branch,'main');
    assert.match(run('status','example').stdout,/a\.txt/);
    assert.match(run('review','example').stdout,/\+changed/);
    assert.equal(JSON.parse(run('profiles','list','example').stdout)[0].name,'build');
    assert.notEqual(run('agent','launch','codex','example').status,0);
    assert.notEqual(run('status','example','--worktree',tmp).status,0);
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
