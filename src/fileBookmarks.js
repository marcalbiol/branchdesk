import {locationKey} from "./recentLocations.js";

export const bookmarksKey="branchdesk.fileBookmarks.v1";
const WORKTREE_LIMIT=40;
const BOOKMARK_LIMIT=40;

export function bookmarkKey(location) {
  return JSON.stringify([locationKey(location),location.kind==="file"?location.line||1:0]);
}

export function editBookmark(books,worktree,location,action,label="") {
  const entries=books[worktree]||[];
  const id=bookmarkKey(location);
  const existing=entries.find(item=>bookmarkKey(item)===id);
  const others=entries.filter(item=>item!==existing);
  if(action==="rename"&&!existing)return books;
  const {kind,path,revision,scope,branch,historyPath,line,column,top,left}=location;
  const next=action==="remove"||action==="toggle"&&existing?others:
    action==="rename"?entries.map(item=>item===existing?{...existing,label:label.trim().slice(0,100)}:item):
    [{kind,path,revision,scope,branch,historyPath,line,column,top,left,label:""},...others].slice(0,BOOKMARK_LIMIT);
  if(!next.length)return Object.fromEntries(Object.entries(books).filter(([path])=>path!==worktree));
  return Object.fromEntries([[worktree,next],...Object.entries(books).filter(([path])=>path!==worktree).slice(0,WORKTREE_LIMIT-1)]);
}
