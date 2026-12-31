import { invoke } from "@tauri-apps/api/core";
import { addLog } from "./operationLog.js";
export const isDesktop = () => Boolean(window.__TAURI_INTERNALS__);
const readActions = new Set(["open", "open_worktree", "status", "worktree_status", "content", "log", "log_page", "history_search",
  "commit_info","commit_children","commit_tree","commit_file","commit_local_file","commit_compare",
  "push_review_preview","push_review_files"]);
const pendingReads = new Map();
const instance = Math.random().toString(36).slice(2);
let sequence = 0;
export async function loggedInvoke(command, args, operation) {
  try { return await invoke(command, args); }
  catch (error) {
    if (!String(error).includes("Git read cancelled")) addLog("error", operation, error);
    throw error;
  }
}
export async function request(path, action, arg = "", value = "", background = false) {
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
