import {loggedInvoke} from "./api.js";
export function toolConfig(executable,args) {
  const parsed=typeof args==="string"?JSON.parse(args||"[]"):args;
  if(!Array.isArray(parsed)||parsed.some(x=>typeof x!=="string"))throw Error("Tool arguments must be a JSON array of strings.");
  return {executable:(executable||"").trim(),args:parsed};
}
export function openEditor(path,file,line,settings) {
  const config=toolConfig(settings.externalEditor,settings.externalEditorArgs);
  if(!config.executable)throw Error("Configure an external editor in Settings.");
  return loggedInvoke("open_external_editor",{path,file,line:line||1,config},"open external editor");
}
export function openBrowser(url,settings={}) {
  const config=toolConfig(settings.externalBrowser,settings.externalBrowserArgs||'["{url}"]');
  return loggedInvoke("open_external_browser",{url,config},"open external browser");
}
