import { invoke } from "@tauri-apps/api/core";
export const isDesktop = () => Boolean(window.__TAURI_INTERNALS__);
export const request = (path, action, arg = "", value = "") =>
  invoke("git_request", { path, action, arg, value });
