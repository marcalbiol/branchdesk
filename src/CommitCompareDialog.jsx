import React,{useEffect,useRef,useState} from "react";
import RevisionInspector from "./RevisionInspector";

export default function CommitCompareDialog({repo,base,target,renderDiff,onClose}){
  const dialog=useRef(null);
  const [revisions,setRevisions]=useState([base,target]);
  useEffect(()=>{dialog.current.showModal();},[]);
  return <dialog ref={dialog} className="commit-compare-dialog" aria-label="Compare versions" onCancel={onClose}>
    <header><div><h2>Compare versions</h2><p><code>{revisions[0]}</code> → <code>{revisions[1]}</code></p></div>
      <button className="secondary" onClick={()=>setRevisions(([a,b])=>[b,a])}>Swap revisions</button>
      <button className="secondary" onClick={onClose}>Back to history</button></header>
    <RevisionInspector repo={repo} base={revisions[0]} target={revisions[1]} renderDiff={renderDiff}/>
  </dialog>;
}
