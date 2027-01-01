export const changelistsKey="branchdesk.changelists.v1";
export const unassignedGroup="unassigned";
const empty={groups:[],assignments:{}};
const GROUP_LIMIT=24;

export function worktreeChangelists(all,path) {
  return all[path]||empty;
}

export function groupForFile(state,path) {
  return Object.hasOwn(state.assignments,path)?state.assignments[path]:unassignedGroup;
}

export function saveGroup(state,id,name) {
  const label=name.trim().slice(0,80);
  if(!label)throw Error("Enter a changelist name.");
  if(state.groups.some(group=>group.id!==id&&group.name.toLowerCase()===label.toLowerCase()))
    throw Error("A changelist already has this name.");
  const existing=state.groups.some(group=>group.id===id);
  if(!existing&&state.groups.length>=GROUP_LIMIT)throw Error("This worktree has reached the 24-changelist limit.");
  const groups=existing?state.groups.map(group=>group.id===id?{id,name:label}:group):[...state.groups,{id,name:label}];
  return {...state,groups};
}

export function removeGroup(state,id) {
  const groups=state.groups.filter(group=>group.id!==id);
  const assignments=Object.fromEntries(Object.entries(state.assignments).filter(([,group])=>group!==id));
  return {groups,assignments};
}

export function assignGroup(state,path,id) {
  if(id!==unassignedGroup&&!state.groups.some(group=>group.id===id))return state;
  const entries=Object.entries(state.assignments).filter(([file])=>file!==path);
  if(id!==unassignedGroup)entries.push([path,id]);
  return {...state,assignments:Object.fromEntries(entries)};
}

export function reconcileChangelists(state,changes) {
  if(!Object.keys(state.assignments).length)return state;
  const active=new Set(changes.map(change=>change.path));
  const renamed=new Map(changes.filter(change=>change.old&&(change.index==="R"||change.work==="R"))
    .map(change=>[change.old,change.path]));
  const entries=Object.entries(state.assignments);
  const kept=new Map(entries.filter(([path])=>active.has(path)));
  for(const [path,group] of entries){
    const target=renamed.get(path);
    if(target&&!kept.has(target))kept.set(target,group);
  }
  if(kept.size===entries.length&&entries.every(([path,group])=>kept.get(path)===group))return state;
  return {...state,assignments:Object.fromEntries(kept)};
}
