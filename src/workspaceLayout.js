export const NAV_IDS=["files","changes","history","stashes","tools","pullRequests","operationLogs"];
export const DEFAULT_LAYOUT={sidebarSide:"left",sidebarWidth:235,filesSide:"left",filesWidth:260,changesVisible:true,navOrder:NAV_IDS};
export function restoreWorkspacePage(page){
  return page==="branches"||page==="branchHistory"?"history":page||"changes";
}
export function moveItem(items,from,to){
  if(from===to||!items.includes(from)||!items.includes(to))return items;
  const result=[...items],index=result.indexOf(from),target=result.indexOf(to);
  result.splice(index,1);result.splice(target,0,from);return result;
}
export function normalizeLayout(value){
  const v=value&&typeof value==="object"?value:{};
  const order=Array.isArray(v.navOrder)?[...new Set(v.navOrder.filter(id=>NAV_IDS.includes(id)))]:[];
  const width=(n,f,min,max)=>Number.isFinite(n)?Math.max(min,Math.min(max,n)):f;
  return {sidebarSide:"left",filesSide:v.filesSide==="right"?"right":"left",
    sidebarWidth:width(v.sidebarWidth,235,160,480),filesWidth:width(v.filesWidth,260,155,520),
    changesVisible:v.changesVisible!==false,
    navOrder:[...order,...NAV_IDS.filter(id=>!order.includes(id))]};
}
