import {useEffect,useRef,useState} from "react";
import {getCurrentWindow} from "@tauri-apps/api/window";
import {isDesktop} from "./api";

export const draftKey=(repo,file)=>JSON.stringify([repo.demo?"example":repo.path,file]);

export function useFileDrafts() {
  const drafts=useRef(new Map()),[count,setCount]=useState(0);
  function update(key,value) {
    const size=drafts.current.size;
    if(value)drafts.current.set(key,value);else drafts.current.delete(key);
    if(size!==drafts.current.size)setCount(drafts.current.size);
  }
  function discardProject(repo) {
    const keys=[...drafts.current.keys()].filter(key=>JSON.parse(key)[0]===(repo.demo?"example":repo.path));
    if(keys.length&&!window.confirm("Discard unsaved file changes for this project?"))return false;
    keys.forEach(key=>drafts.current.delete(key));setCount(drafts.current.size);return true;
  }
  useEffect(()=>{
    const beforeUnload=e=>{if(drafts.current.size){e.preventDefault();e.returnValue="";}};
    window.addEventListener("beforeunload",beforeUnload);
    let disposed=false,unlisten;
    if(isDesktop())try{getCurrentWindow().onCloseRequested(event=>{
      if(drafts.current.size&&!window.confirm("Close Branchdesk and discard all unsaved file changes?"))
        event.preventDefault();
    }).then(fn=>{if(disposed)fn();else unlisten=fn;}).catch(()=>{});}catch{}
    return()=>{disposed=true;unlisten?.();window.removeEventListener("beforeunload",beforeUnload);};
  },[]);
  return {drafts,update,count,discardProject};
}
