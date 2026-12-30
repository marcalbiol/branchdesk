import React,{useEffect,useRef,useState} from "react";
import {Layers3,History,GitBranch,Archive,GitFork,FileText,PanelTop,Folder} from "lucide-react";

const items=[
  ["files","Project files",Folder],["changes","Local changes",Layers3],["history","Git log",History],
  ["branches","Branches",GitBranch],["stashes","Stashes",Archive],
  ["tools","Repository tools",GitFork],["operationLogs","Operation logs",FileText]
];

export default function WorkspaceNavigation({page,onNavigate}) {
  const [labels,setLabels]=useState(false);
  const root=useRef(null),toggle=useRef(null);
  const active=["branchHistory","compare"].includes(page)?"branches":page;
  useEffect(()=>{
    if(!labels)return;
    const outside=e=>{if(!root.current?.contains(e.target))setLabels(false);};
    const key=e=>{if(e.key==="Escape"){setLabels(false);toggle.current?.focus();}};
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
  },[labels]);
  function go(id){setLabels(false);onNavigate(id==="files"&&active==="files"?"closeFiles":id);}
  return <nav className="workspace-navigation" ref={root} aria-label="Workspace navigation">
    <div className="navigation-icons">
      {items.map(([id,label,Icon])=><button key={id} title={label} aria-label={label}
        aria-current={active===id?"page":undefined} onClick={()=>go(id)}><Icon size={17}/></button>)}
      <button ref={toggle} title="Navigation labels" aria-label="Navigation labels" aria-expanded={labels}
        onClick={()=>setLabels(v=>!v)}><PanelTop size={15}/></button>
    </div>
    {labels&&<div className="navigation-labels dropdown">
      {items.map(([id,label,Icon])=><button key={id} aria-current={active===id?"page":undefined} onClick={()=>go(id)}>
        <Icon size={16}/> {label}</button>)}
    </div>}
  </nav>;
}
