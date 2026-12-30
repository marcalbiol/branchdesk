export const DEFAULT_SETTINGS = {
  projectNavigation: "tabs", theme: "dark", density: "comfortable", diffMode: "split",
  refreshSeconds: 15, restoreWorkspace: true, autoFetch: false, autoFetchMinutes: 5
};
export function fetchIntervalMs(settings) {
  const minutes=Number(settings.autoFetchMinutes);
  return settings.autoFetch && Number.isFinite(minutes) && minutes>=1 && minutes<=1440 ? minutes*60000 : 0;
}
export const EMPTY_WORKSPACE = {groups: [], activeGroup: "", activePath: ""};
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
  const slash = group.label.indexOf("/");
  return slash < 0 ? group.label : group.label.slice(slash + 1);
}
export function registerProject(workspace, repo) {
  const groups = (repo.remoteDetails || []).map(r=>remoteGroup(r.url)).filter(Boolean);
  const unique = [...new Map(groups.map(g=>[g.id,g])).values()];
  if (!unique.length) unique.push({id:"local",label:"Local repositories"});
  const next = workspace.groups.map(g=>({...g,projects:[...g.projects]}));
  for (const group of unique) {
    let target=next.find(g=>g.id===group.id);
    if (!target) {target={...group,projects:[]};next.push(target);}
    const previous=workspace.groups.flatMap(g=>g.projects).find(p=>p.path===repo.path);
    const entry={path:repo.path,name:repo.name,branch:repo.branch||"",context:previous?.context||{}};
    const index=target.projects.findIndex(p=>p.path===repo.path);
    if(index<0)target.projects.push(entry);else target.projects[index]=entry;
  }
  for(const g of next)if(!unique.some(u=>u.id===g.id))g.projects=g.projects.filter(p=>p.path!==repo.path);
  return {groups:next.filter(g=>g.projects.length),activeGroup:unique.find(g=>g.id===workspace.activeGroup)?.id||unique[0].id,activePath:repo.path};
}
export function saveContext(workspace,path,context) {
  if(!path) return workspace;
  return {...workspace,groups:workspace.groups.map(g=>({...g,projects:g.projects.map(p=>p.path===path?{...p,context}:p)}))};
}
export function removeProject(workspace,path) {
  return {...workspace,groups:workspace.groups.map(g=>({...g,projects:g.projects.filter(p=>p.path!==path)})).filter(g=>g.projects.length),
    activePath:workspace.activePath===path?"":workspace.activePath};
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
