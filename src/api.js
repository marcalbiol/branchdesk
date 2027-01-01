import { invoke } from "@tauri-apps/api/core";
import { addLog } from "./operationLog.js";
export const isDesktop = () => Boolean(window.__TAURI_INTERNALS__);
const readActions = new Set(["open", "open_worktree", "open_light", "open_worktree_light", "status", "status_metadata", "worktree_status", "content", "log", "log_page", "history_search",
  "tag_list","remote_list","branch_log","tag_log","remote_log","project_files","project_file_search","project_file_preview","project_file_media","worktree_list","worktree_resolve_base","reflog","stash_list","stash_show","shelf_list","shelf_preview","shelf_read","shelf_restore_preview","blame","branch_info",
  "commit_info","commit_children","commit_tree","commit_file","commit_local_file","commit_compare",
  "file_history","file_history_content","find_in_files",
  "push_review_preview","push_review_files","extensions_status"]);
const pendingReads = new Map();
const instance = Math.random().toString(36).slice(2);
let sequence = 0;
const tasks=new Map(), listeners=new Set();
let taskSnapshot=[];
function publishTasks(){taskSnapshot=[...tasks.values()];for(const listener of listeners)listener();}
export const subscribeTasks=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
export const getTasks=()=>taskSnapshot;
export async function loggedInvoke(command, args, operation) {
  try { return await invoke(command, args); }
  catch (error) {
    if (operation!=="find_in_files"&&!String(error).includes("Git read cancelled")) addLog("error", operation, error);
    throw error;
  }
}
export async function request(path, action, arg = "", value = "", background = false) {
  const id=++sequence;
  const label=({open:"Opening project",open_light:"Opening project",open_worktree:"Opening worktree",open_worktree_light:"Opening worktree",
    status:"Checking repository",status_metadata:"Checking synchronization",worktree_status:"Checking changes",log:"Loading Git history",log_page:"Loading Git history",
    content:"Loading diff",project_files:"Loading files",project_file_preview:"Loading file",fetch:"Fetching"})[action];
  if(label){tasks.set(id,{id,label,path});publishTasks();}
  try{return await performRequest(path,action,arg,value,background);}
  finally{if(label){tasks.delete(id);publishTasks();}}
}
async function performRequest(path, action, arg = "", value = "", background = false) {
  if (!readActions.has(action))
    return loggedInvoke("git_request", { path, action, arg, value, ...(background ? {background: true} : {}) }, action);
  const requestId = instance + "-" + (++sequence);
  const read = { action, cancelled: false };
  pendingReads.set(requestId, read);
  try {
    const result = await loggedInvoke("git_request", { path, action, arg, value, requestId }, action);
    if (read.cancelled) throw Error("Git read cancelled");
    return result;
  } finally { pendingReads.delete(requestId); }
}
export function cancelReads(actions) {
  const ids = [];
  for (const [id, read] of pendingReads) {
    if (!read.cancelled && (!actions || actions.includes(read.action))) {
      read.cancelled = true;
      ids.push(id);
    }
  }
  if (ids.length) invoke("cancel_git_reads", { requestIds: ids }).catch(() => {});
}
