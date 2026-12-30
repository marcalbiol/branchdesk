import { invoke } from "@tauri-apps/api/core";
import { addLog } from "./operationLog.js";
export const isDesktop = () => Boolean(window.__TAURI_INTERNALS__);
export async function loggedInvoke(command, args, operation) {
  try { return await invoke(command, args); }
  catch (error) { addLog("error", operation, error); throw error; }
}
export const request = (path, action, arg = "", value = "") =>
  loggedInvoke("git_request", { path, action, arg, value }, action);
