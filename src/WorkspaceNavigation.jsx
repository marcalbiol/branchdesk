import React,{useEffect,useRef,useState} from "react";
import {moveItem} from "./workspaceLayout.js";
import {Layers3,History,GitBranch,Archive,GitFork,FileText,PanelTop,PanelLeftOpen,Folder,GitPullRequest,Play} from "lucide-react";

const items=[
  ["files","Project files",Folder],["changes","Local changes",Layers3],["history","Git log",History],
  ["branches","Branches",GitBranch],["stashes","Stashes",Archive],
  ["tools","Repository tools",GitFork],["pullRequests","Pull requests",GitPullRequest],["operationLogs","Operation logs",FileText],["runs","Run configurations",Play]
];

export default function WorkspaceNavigation({order,onReorder,page,onNavigate,changes=0,conflicts=0,drafts=0,collapsed,onExpand}) {
  const [labels,setLabels]=useState(false);
  const root=useRef(null),toggle=useRef(null),drag=useRef(null);
  const ordered=order?[...order.map(id=>items.find(item=>item[0]===id)).filter(Boolean),...items.filter(item=>!order.includes(item[0]))]:items;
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
      {collapsed&&<button className="navigation-expand" title="Expand sidebar" aria-label="Expand sidebar" onClick={onExpand}><PanelLeftOpen size={19}/></button>}
      {ordered.map(([id,label,Icon])=>{
        const count=id==="changes"?changes:id==="files"?drafts:0;
        const detail=id==="changes"&&conflicts?`${conflicts} conflict${conflicts===1?"":"s"}`:count?`${count} ${id==="files"?"unsaved files":"changed files"}`:"";
        return <button key={id} data-section={id} draggable onDragStart={e=>{drag.current=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move";}} onDragOver={e=>{if(drag.current)e.preventDefault();}} onDrop={e=>{if(drag.current){e.preventDefault();onReorder?.(moveItem(order,drag.current,id));drag.current=null;}}} onDragEnd={()=>{drag.current=null;}} title={detail?`${label} · ${detail}`:label} aria-label={label}
          aria-description={detail||undefined} aria-current={active===id?"page":undefined} onClick={()=>go(id)}>
          <Icon size={19}/>{count>0&&<span aria-hidden="true" className={"rail-badge "+(id==="files"?"draft":conflicts?"conflict":"changed")}>{count>99?"99+":count}</span>}
        </button>;
      })}
      <button className="navigation-label-toggle" ref={toggle} title="Navigation labels" aria-label="Navigation labels" aria-expanded={labels}
        onClick={()=>setLabels(v=>!v)}><PanelTop size={15}/></button>
    </div>
    {labels&&<div className="navigation-labels dropdown">
      {ordered.map(([id,label,Icon])=><button key={id} aria-current={active===id?"page":undefined} onClick={()=>go(id)}>
        <Icon size={16}/> {label}</button>)}
    </div>}
  </nav>;
}
