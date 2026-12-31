import {useRef,useState} from "react";
import {request} from "./api.js";
import {runWorkspaceSync} from "./workspaceSync.js";

export default function useWorkspaceSync(onSettled) {
  const runningRef=useRef(false);
  const [running,setRunning]=useState(false);
  const [results,setResults]=useState({});
  async function run(paths,action) {
    if(runningRef.current||!paths.length)return;
    runningRef.current=true;
    setRunning(true);
    try {
      await runWorkspaceSync(paths,action,
        async(path,operation)=>{
          try {return await request(path,operation==="pull"?"workspace_pull":"fetch");}
          finally {await onSettled(path).catch(()=>{});}
        },
        entry=>setResults(current=>({...current,[entry.path]:entry})));
    } finally {
      runningRef.current=false;
      setRunning(false);
    }
  }
  return {run,running,results};
}
