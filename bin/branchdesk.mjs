#!/usr/bin/env node
import {execFileSync,spawn} from 'node:child_process';
import {readFileSync,realpathSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const agents = new Set(['codex','claude']);
const usage = `Usage: node bin/branchdesk.mjs --workspace <file> <command>
  workspace list
  worktree list <project>
  profiles list <project>
  status <project> [--worktree <path>]
  review <project> [--worktree <path>]
  agent launch <codex|claude> <project> [--worktree <path>] --confirm
  profile run <project> <profile> [--worktree <path>] --confirm`;

function git(cwd,args) {
  try { return execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}); }
  catch(error) { throw Error(error.stderr?.toString().trim() || 'Git command failed'); }
}
export function parseWorktrees(output) {
  return output.split('\0\0').filter(Boolean).map(block=>{
    const fields=block.split('\0');
    const get=key=>fields.find(field=>field.startsWith(key+' '))?.slice(key.length+1) || '';
    return {path:get('worktree'),head:get('HEAD'),branch:get('branch').replace(/^refs\/heads\//,''),
      locked:fields.some(field=>field==='locked'||field.startsWith('locked '))};
  });
}
export function loadWorkspace(file) {
  const data=JSON.parse(readFileSync(file,'utf8'));
  if(!Array.isArray(data.projects))throw Error('Workspace must contain a projects array.');
  const seen=new Set();
  return data.projects.map(project=>{
    if(typeof project.name!=='string'||!project.name||seen.has(project.name)||typeof project.path!=='string')
      throw Error('Projects require unique names and paths.');
    seen.add(project.name);
    return {...project,path:realpathSync(path.resolve(path.dirname(file),project.path)),profiles:project.profiles||[]};
  });
}
function worktrees(project) { return parseWorktrees(git(project.path,['worktree','list','--porcelain','-z'])); }
function selectWorktree(project,requested) {
  const root=realpathSync(requested?path.resolve(requested):project.path);
  const found=worktrees(project).find(tree=>{
    try {return realpathSync(tree.path)===root;} catch {return false;}
  });
  if(!found)throw Error('The requested worktree does not belong to this project.');
  return found.path;
}
function launch(executable,args,cwd,agent=false) {
  // Agent names are fixed above. No user-provided arguments enter a shell.
  const windowsAgent=agent&&process.platform==='win32';
  const child=windowsAgent?spawn('cmd.exe',['/d','/c',executable],{cwd,stdio:'inherit'}):
    spawn(executable,args,{cwd,stdio:'inherit'});
  child.on('error',error=>{console.error(error.message);process.exitCode=1;});
  child.on('exit',(code,signal)=>{console.error(`Process finished (${signal||code}).`);process.exitCode=code??1;});
}
export function main(argv) {
  if(argv.includes('--help')||!argv.length){console.log(usage);return;}
  const args=[...argv];
  function option(name) {
    const i=args.indexOf(name);if(i<0)return undefined;
    const value=args[i+1];if(!value||value.startsWith('--'))throw Error(`Missing value for ${name}`);
    args.splice(i,2);return value;
  }
  const file=option('--workspace');if(!file)throw Error('Provide --workspace <file>.');
  const tree=option('--worktree');
  const confirm=args.includes('--confirm');if(confirm)args.splice(args.indexOf('--confirm'),1);
  if(args.some(arg=>arg.startsWith('--')))throw Error(usage);
  const projects=loadWorkspace(path.resolve(file));
  const print=value=>console.log(JSON.stringify(value,null,2));
  if(args.join(' ')==='workspace list'&&!tree&&!confirm){print(projects.map(({name,path})=>({name,path})));return;}
  const [command,verb,projectName,profileName]=args;
  const name=command==='status'||command==='review'?verb:command==='agent'?profileName:command==='profile'?projectName:projectName;
  const project=projects.find(p=>p.name===name);if(!project)throw Error('Unknown project.');
  if(command==='worktree'&&verb==='list'&&args.length===3&&!tree&&!confirm){print(worktrees(project));return;}
  if(command==='profiles'&&verb==='list'&&args.length===3&&!tree&&!confirm){print(project.profiles.map(p=>({name:p.name})));return;}
  const cwd=selectWorktree(project,tree);
  if(command==='status'&&args.length===2&&!confirm){console.log(git(cwd,['status','--short','--branch']));return;}
  if(command==='review'&&args.length===2&&!confirm){
    console.log(git(cwd,['status','--short']));
    console.log(git(cwd,['diff','--no-ext-diff','--']));
    console.log(git(cwd,['diff','--cached','--no-ext-diff','--']));return;
  }
  if(command==='agent'&&verb==='launch'&&args.length===4&&confirm&&agents.has(projectName)){
    console.error(`Launching ${projectName} in ${cwd}`);launch(projectName,[],cwd,true);return;
  }
  if(command==='profile'&&verb==='run'&&args.length===4&&confirm){
    const profile=project.profiles.find(p=>p.name===profileName);
    if(!profile||typeof profile.executable!=='string'||!profile.executable||!Array.isArray(profile.args)||
      profile.args.some(a=>typeof a!=='string')||Object.keys(profile.secrets||{}).length||Object.keys(profile.env||{}).length)
      throw Error('Invalid profile or unsupported environment settings.');
    const relative=profile.cwd||'.';
    if(path.isAbsolute(relative)||relative.split(/[\\/]/).includes('..'))throw Error('Invalid profile directory.');
    const dir=realpathSync(path.join(cwd,relative)),root=realpathSync(cwd),rel=path.relative(root,dir);
    if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Profile directory is outside the worktree.');
    console.error(`Starting ${profile.name} in ${dir}`);launch(profile.executable,profile.args,dir);return;
  }
  throw Error(usage);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  try{main(process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=1;}
}
