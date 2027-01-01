import React,{useEffect,useId,useRef,useState} from "react";
import {Check,ChevronDown,Folder,FolderOpen,LayoutGrid,Plus,X} from "lucide-react";
import {orderedWorkspaces,workspaceProjects} from "./workspace.js";
import "./project-switcher.css";

export default function ProjectSwitcher({workspace,recentPaths,activePath,name,groupLabel,disabled,busy,onSelect,onOpen,onConnect,onManage,onRemove}){
  const [open,setOpen]=useState(false);
  const root=useRef(null),trigger=useRef(null),panel=useRef(null);
  const id=useId();
  const projects=new Map(workspaceProjects(workspace).map(project=>[project.path,project]));
  const recent=[...new Set(recentPaths)].map(path=>projects.get(path)||{path,name:path.split(/[\\/]/).filter(Boolean).at(-1)||path});
  function close(){
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(()=>{
    if(!open)return;
    const dismiss=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener("pointerdown",dismiss);
    return()=>document.removeEventListener("pointerdown",dismiss);
  },[open]);
  function select(project,group){
    close();
    onSelect(group,project);
  }
  function keyboard(event){
    if(event.key==="Escape"&&open){
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if(!["ArrowDown","ArrowUp"].includes(event.key))return;
    if(!open){
      event.preventDefault();
      setOpen(true);
      return;
    }
    const items=[...panel.current.querySelectorAll("button:not(:disabled)")];
    const current=items.indexOf(document.activeElement);
    const next=current<0?(event.key==="ArrowDown"?0:items.length-1):
      (current+(event.key==="ArrowDown"?1:-1)+items.length)%items.length;
    event.preventDefault();
    items[next]?.focus();
  }
  function row(project,group,removable=false){
    const active=project.path===activePath&&group===workspace.activeGroup;
    return <div key={project.path} className="project-switcher-entry"><button className="project-switcher-row" disabled={disabled}
      aria-current={active?"true":undefined} title={[project.path,project.branch].filter(Boolean).join(" · ")}
      onClick={()=>select(project,group)}>
      <Folder size={15}/><span>{project.name}</span><small>{project.branch}</small>{active&&<Check size={14}/>}
    </button>{removable&&<button className="project-switcher-remove" disabled={disabled||busy}
      aria-label={"Remove project "+project.name} title={"Remove project "+project.name}
      onClick={()=>{close();onRemove(project);}}><X size={14}/></button>}</div>;
  }
  return <div className="project-switcher" ref={root} onKeyDown={keyboard}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <button className="project-select-trigger" ref={trigger} aria-expanded={open} aria-controls={open?id:undefined}
      aria-description={groupLabel?`Workspace: ${groupLabel}`:undefined}
      aria-label={name?"Switch project, current project "+name:"Switch project"} title={activePath||"Switch project"}
      onClick={()=>setOpen(!open)}><Folder size={16}/><span>{name||"Projects"}</span><ChevronDown size={14}/></button>
    {open&&<div id={id} ref={panel} className="project-switcher-panel" role="region" aria-label="Project selector">
      {recent.length>0&&<section aria-label="Recent projects"><h2>Recent projects</h2>{recent.map(project=>{
        const activeGroup=workspace.groups.find(group=>group.id===workspace.activeGroup&&group.projects.some(item=>item.path===project.path));
        return row(project,activeGroup?.id||project.group);
      })}</section>}
      {orderedWorkspaces(workspace).map(group=><section key={group.id} aria-label={group.label}>
        <h2 title={group.label}>{group.label}</h2>
        {group.projects.map(project=>row(project,group.id,true))}
      </section>)}
      <div className="project-switcher-actions">
        <button disabled={disabled} onClick={()=>{close();onOpen();}}><FolderOpen size={15}/> Open repository…</button>
        <button disabled={disabled||busy} onClick={()=>{close();onConnect();}}><Plus size={15}/> Connect project…</button>
        <button disabled={disabled||busy} onClick={()=>{close();onManage();}}><LayoutGrid size={15}/> Manage workspaces</button>
      </div>
    </div>}
  </div>;
}
