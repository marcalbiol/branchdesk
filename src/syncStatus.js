export function getSyncStatus(repo){
  if(repo.syncStatus)return repo.syncStatus;
  const raw=String(repo.aheadBehind??"").trim().split(/\s+/);
  if(raw.length===2&&raw.every(v=>/^\d+$/.test(v)))return {state:"tracking",ahead:Number(raw[0]),behind:Number(raw[1])};
  return {state:repo.branch?"no_upstream":"detached"};
}
export function syncLabel(status){
  return {no_upstream:"No upstream",detached:"Detached HEAD",loading:"Checking sync…",error:"Sync status unavailable"}[status.state]||"";
}
