export const recentLocationsKey = "branchdesk.recentLocations.v1";
const LIMIT = 30;
const WORKTREE_LIMIT = 40;
const empty = {recent:[], stack:[], index:-1};

export function worktreeLocations(all, worktree) {
  return all[worktree] || empty;
}

export function locationKey(location) {
  return JSON.stringify([location.kind,location.path,location.revision||"",location.scope||"",location.branch||""]);
}

function reference(location) {
  const {kind,path,revision,scope,branch,historyPath,line,column,top,left}=location;
  return {kind,path,revision,scope,branch,historyPath,line,column,top,left};
}

function put(all, worktree, value) {
  const rest=Object.entries(all).filter(([path])=>path!==worktree).slice(0,WORKTREE_LIMIT-1);
  return Object.fromEntries([[worktree,value],...rest]);
}

export function visitLocation(all, worktree, location) {
  if(!location.path)return all;
  const context=worktreeLocations(all,worktree);
  const id=locationKey(location);
  const previous=context.recent.find(item=>locationKey(item)===id);
  const next=reference({...previous,...location});
  const same=context.index>=0&&locationKey(context.stack[context.index])===id;
  if(same&&previous&&previous===context.recent[0]&&Object.keys(next).every(key=>next[key]===previous[key]))return all;
  const stack=same?context.stack.map((item,i)=>i===context.index?next:item):
    [...context.stack.slice(0,context.index+1),next].slice(-LIMIT);
  const recent=[next,...context.recent.filter(item=>locationKey(item)!==id)].slice(0,LIMIT);
  return put(all,worktree,{stack,recent,index:same?context.index:stack.length-1});
}

export function moveLocation(all, worktree, delta) {
  const context=worktreeLocations(all,worktree);
  const index=context.index+delta;
  const location=context.stack[index];
  if(!location)return {state:all,location:null};
  return {location,state:put(all,worktree,{...context,index})};
}

export function updateLocationPosition(all, worktree, location, coordinates) {
  const context=worktreeLocations(all,worktree);
  const id=locationKey(location);
  if(!context.recent.some(item=>locationKey(item)===id))return all;
  const update=item=>locationKey(item)===id?reference({...item,...coordinates}):item;
  return put(all,worktree,{...context,recent:context.recent.map(update),stack:context.stack.map(update)});
}
