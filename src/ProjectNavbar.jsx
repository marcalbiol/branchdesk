import React,{useEffect,useRef,useState} from "react";
import {moveItem} from "./workspaceLayout.js";
import {ChevronDown,Folder,Plus,X} from "lucide-react";

export default function ProjectNavbar({projects=[],activePath,mode,onProject,onRemove,onConnect,disabled}){
  const [open,setOpen]=useState(false),root=useRef(null),drag=useRef(null);
  const [order,setOrder]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem("branchdesk.projectOrder")||"[]");
      return Array.isArray(saved)?[...new Set(saved.filter(path=>typeof path==="string"))]:[];
    } catch { return []; }
  });
  const paths=projects.map(p=>p.path);
  const ordered=[...order.filter(p=>paths.includes(p)),...paths.filter(p=>!order.includes(p))].map(path=>projects.find(p=>p.path===path));
  function reorder(target){const next=moveItem(ordered.map(p=>p.path),drag.current,target);setOrder(next);try{localStorage.setItem("branchdesk.projectOrder",JSON.stringify(next));}catch{}drag.current=null;}
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==="Escape"){setOpen(false);root.current?.querySelector("button")?.focus();}};
    document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",key);};
  },[open]);
  const active=projects.find(p=>p.path===activePath);
  const select=p=>{setOpen(false);if(p.path!==activePath)onProject(p);};
  return <nav className="project-navbar" aria-label="Projects">
    <span className="project-nav-label">PROJECTS</span>
    {mode==="tabs"?<div className="project-nav-tabs">{ordered.map(p=><div className={"project-tab-wrap "+(p.path===activePath?"active":"")} key={p.path}><button className="project-tab-select" draggable onDragStart={e=>{drag.current=p.path;e.dataTransfer.setData("text/plain",p.path);}} onDragOver={e=>{if(drag.current)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(drag.current)reorder(p.path);}} onDragEnd={()=>{drag.current=null;}}
      aria-current={p.path===activePath?"page":undefined} disabled={disabled} onClick={()=>select(p)}><Folder size={15}/><span>{p.name}</span></button><button className="project-tab-remove" title={"Remove project "+p.name} aria-label={"Remove project "+p.name} disabled={disabled} onClick={()=>onRemove(p)}><X size={13}/></button></div>)}</div>:
      <div className="project-selector" ref={root}><button className="project-select-trigger" aria-expanded={open} onClick={()=>setOpen(!open)}>
        <Folder size={15}/><span>{active?.name||"Select project"}</span><ChevronDown size={14}/></button>
        {open&&<div className="project-menu dropdown">{ordered.map(p=><div key={p.path} className="project-menu-row">
          <button className={p.path===activePath?"active":""} disabled={disabled} onClick={()=>select(p)}><Folder size={15}/><span>{p.name}</span></button>
          <button className="icon-btn" title={"Remove project "+p.name} aria-label={"Remove project "+p.name} disabled={disabled} onClick={()=>{setOpen(false);onRemove(p);}}><X size={14}/></button>
        </div>)}</div>}
      </div>}
    <button className="icon-btn" title="Connect project" onClick={onConnect}><Plus size={16}/></button>
  </nav>;
}
