export const DEFAULT_SETTINGS = {
  projectNavigation: "dropdown", theme: "dark", density: "comfortable", diffMode: "split",
  refreshSeconds: 15, restoreWorkspace: true, autoFetch: false, autoFetchMinutes: 5,
  externalEditor:"",externalEditorArgs:'["--goto","{file}:{line}"]',externalBrowser:"",externalBrowserArgs:'["{url}"]'
};
export function fetchIntervalMs(settings) {
  const minutes=Number(settings.autoFetchMinutes);
  return settings.autoFetch && Number.isFinite(minutes) && minutes>=1 && minutes<=1440 ? minutes*60000 : 0;
}
export const EMPTY_WORKSPACE = {groups: [], activeGroup: "", activePath: ""};
export const WORKSPACE_COLORS = {purple:"#a78bfa",teal:"#2cb5aa",blue:"#5599ed",orange:"#df8b42",pink:"#d47d9e"};
export function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
export function writeStored(key, value) {
  try { const serialized=JSON.stringify(value); if(localStorage.getItem(key)!==serialized)localStorage.setItem(key,serialized); } catch {}
}
// Group by hosting namespace, removing credentials and URL parameters.
export function remoteGroup(raw) {
  if (!raw) return null;
  let host, path;
  try {
    if (/^[^/@]+@[^:]+:/.test(raw)) {
      const m = raw.match(/^[^/@]+@([^:]+):(.+)$/);
      host = m[1]; path = m[2];
    } else {
      const u = new URL(raw);
      if (!["https:", "http:", "ssh:", "git:"].includes(u.protocol)) return null;
      host = u.hostname; path = u.pathname;
    }
  } catch { return null; }
  const parts = path.split("/").filter(Boolean);
  if (!host || parts.length < 2) return null;
  const namespace = parts.slice(0,-1).join("/");
  const id = (host + "/" + namespace).toLowerCase();
  return {id, label: host + "/" + namespace};
}
export function workspaceName(group) {
  if (!group) return "Example workspace";
  if (group.custom) return group.label;
  const slash = group.label.indexOf("/");
  return slash < 0 ? group.label : group.label.slice(slash + 1);
}
export function workspaceProjects(workspace) {
  const projects=new Map();
  for(const group of workspace.groups){
    for(const project of group.projects){
      if(!projects.has(project.path)||!group.custom)projects.set(project.path,{...project,group:group.id});
    }
  }
  return [...projects.values()];
}
export function orderedWorkspaces(workspace) {
  return [...workspace.groups].sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite));
}
export function workspaceProject(workspace,id) {
  const group=workspace.groups.find(g=>g.id===id);
  return group?.projects.find(p=>p.path===(group.lastPath||workspace.activePath))||group?.projects[0];
}
export function selectWorkspace(workspace,id,path) {
  if(!workspace.groups.some(g=>g.id===id&&g.projects.some(p=>p.path===path)))return workspace;
  if(workspace.activeGroup===id&&workspace.activePath===path)return workspace;
  return {...workspace,groups:workspace.groups.map(g=>g.id===id?{...g,lastPath:path}:g),activeGroup:id,activePath:path};
}
function withProjects(group,projects) {
  return {...group,projects,lastPath:projects.some(p=>p.path===group.lastPath)?group.lastPath:""};
}
function withGroups(workspace,groups) {
  const containing=groups.filter(g=>g.projects.some(p=>p.path===workspace.activePath));
  const active=containing.find(g=>g.id===workspace.activeGroup)||containing.find(g=>!g.custom)||containing[0];
  return active?selectWorkspace({...workspace,groups},active.id,workspace.activePath):{...workspace,groups,activeGroup:"",activePath:""};
}
export function saveCustomWorkspace(workspace,{id,label,color,favorite,paths}) {
  const existing=workspace.groups.find(g=>g.id===id);
  const name=label.trim();
  if(!name||!id.startsWith("custom:")||(existing&&!existing.custom))return workspace;
  const projects=workspaceProjects(workspace).filter(project=>paths.includes(project.path)).map(({group,...project})=>project);
  const group=withProjects({id,label:name,custom:true,color:Object.hasOwn(WORKSPACE_COLORS,color)?color:"purple",favorite:!!favorite,
    lastPath:existing?.lastPath},projects);
  return withGroups(workspace,existing?workspace.groups.map(g=>g.id===id?group:g):[...workspace.groups,group]);
}
export function removeCustomWorkspace(workspace,id) {
  return withGroups(workspace,workspace.groups.filter(g=>g.id!==id||!g.custom));
}
function projectStatus(repo,updatedAt) {
  if(repo.loadingStatus)return undefined;
  if(!Array.isArray(repo.changes))return undefined;
  return {branch:repo.branch||"",upstream:repo.syncStatus?.upstream||"",syncState:repo.syncStatus?.state||"",
    ...worktreeCounts(repo.changes),operation:repo.inProgress||"",updatedAt};
}
function worktreeCounts(changes) {
  return {count:changes.length,conflicts:changes.filter(change=>change.conflict).length};
}
export function registerProject(workspace,repo,groupId=workspace.activeGroup) {
  const namespaces=(repo.remoteDetails||[]).map(r=>remoteGroup(r.url)).filter(Boolean);
  const automatic=new Map(namespaces.map(g=>[g.id,g]));
  if(!automatic.size)automatic.set("local",{id:"local",label:"Local repositories"});
  const previous=workspaceProjects(workspace).find(p=>p.path===repo.path);
  const entry={path:repo.path,name:repo.name,branch:repo.branch||"",context:previous?.context||{},status:projectStatus(repo,Date.now())||previous?.status};
  const groups=workspace.groups.map(group=>{
    const member=group.projects.some(p=>p.path===repo.path);
    const belongs=group.custom?member:automatic.has(group.id);
    if(!belongs){
      return member?withProjects(group,group.projects.filter(p=>p.path!==repo.path)):group;
    }
    return {...group,projects:member?group.projects.map(p=>p.path===repo.path?entry:p):[...group.projects,entry]};
  }).filter(g=>g.custom||g.projects.length);
  for(const group of automatic.values()){
    if(!groups.some(g=>g.id===group.id))groups.push({...group,projects:[entry]});
  }
  const activeGroup=groups.find(g=>g.id===groupId&&g.projects.some(p=>p.path===repo.path))?.id||automatic.keys().next().value;
  return {...workspace,groups:groups.map(g=>g.id===activeGroup?{...g,lastPath:repo.path}:g),activeGroup,activePath:repo.path};
}
export function updateProjectStatus(workspace,repo,updatedAt=Date.now(),worktreeOnly=false) {
  if(!Array.isArray(repo.changes))return workspace;
  const counts=worktreeCounts(repo.changes);
  const fullStatus=worktreeOnly?null:projectStatus(repo,updatedAt);
  function update(project) {
    if(project.path!==repo.path)return project;
    if(fullStatus)return {...project,branch:fullStatus.branch,status:fullStatus};
    if(!project.status)return project;
    return {...project,status:{...project.status,...counts,changesUpdatedAt:updatedAt}};
  }
  return {...workspace,groups:workspace.groups.map(group=>group.projects.some(p=>p.path===repo.path)?
    {...group,projects:group.projects.map(update)}:group)};
}
export function saveContext(workspace,path,context) {
  if(!path) return workspace;
  return {...workspace,groups:workspace.groups.map(g=>({...g,projects:g.projects.map(p=>p.path===path?{...p,context}:p)}))};
}
export function removeProject(workspace,path) {
  const groups=workspace.groups.map(g=>withProjects(g,g.projects.filter(p=>p.path!==path))).filter(g=>g.custom||g.projects.length);
  return withGroups(workspace,groups);
}

// Display only while reopening. Never use cached metadata to enable Git actions.
export function rememberSummary(cache,state) {
  cache.delete(state.path);
  cache.set(state.path,{name:state.name,branch:state.branch,count:state.changes.length});
  if(cache.size>8)cache.delete(cache.keys().next().value);
}
export function decodeSummaryCache(value) {
  const cache=new Map();
  if(value?.version!==1||!Array.isArray(value.entries))return cache;
  for(const entry of value.entries.slice(-8)){
    if(!Array.isArray(entry)||entry.length!==2)continue;
    const [path,summary]=entry;
    if(typeof path!=="string"||!path||typeof summary?.name!=="string"||
      typeof summary?.branch!=="string"||!Number.isSafeInteger(summary?.count)||summary.count<0)continue;
    cache.set(path,{name:summary.name,branch:summary.branch,count:summary.count});
  }
  return cache;
}
export function encodeSummaryCache(cache) {
  return {version:1,entries:[...cache].slice(-8).map(([path,{name,branch,count}])=>[path,{name,branch,count}])};
}
export function loadSummaryCache() {
  return decodeSummaryCache(readStored("branchdesk.summaries",null));
}
export function saveSummaryCache(cache) {
  const previous=readStored("branchdesk.summaries",null);
  // Preserve data written by a newer application version.
  if(previous?.version>1)return;
  writeStored("branchdesk.summaries",encodeSummaryCache(cache));
}
