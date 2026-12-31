import React,{useEffect,useRef,useState} from "react";
import {FolderGit2,LayoutGrid,Plus,Star,X} from "lucide-react";
import {orderedWorkspaces,workspaceProjects,WORKSPACE_COLORS} from "./workspace.js";
import "./manage-workspaces.css";

const operationLabels={rebase:"Rebase",merge:"Merge",revert:"Revert","cherry-pick":"Cherry-pick"};
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"medium"});

export function WorkspaceIcon({group}) {
  const color=WORKSPACE_COLORS[group.color];
  return group.favorite?<Star size={15} style={{color}}/>:<LayoutGrid size={15} style={{color}}/>;
}

function ProjectStatus({project,onOpen,checked,onCheck,result,onRetry,running}) {
  const {status}=project;
  const noUpstream=status?.syncState==="no_upstream"||status?.syncState==="detached";
  const upstream=status?.upstream?.replace(/^refs\/(remotes|heads)\//,"")||(noUpstream?"No upstream":"Upstream unavailable");
  const changes=status?.count?`${status.count} changed`:"Clean";
  return <li className="workspaces-project-status">
    <label className="workspace-sync-select"><input type="checkbox" checked={checked}
      aria-label={`Select ${project.name} for sync`} onChange={event=>onCheck(event.target.checked)}/> Include in sync</label>
    <button className="workspaces-project-link" aria-label={`Open ${project.path}`} onClick={onOpen}>
      <FolderGit2 size={17}/>
      <span><strong>{project.name}</strong><small>{project.path}</small></span>
    </button>
    {status ? <>
      <div className="workspaces-status-details">
        <span title="Branch">{status.branch||"Detached HEAD"}</span>
        <span title={status.upstream||"Upstream"}>{upstream}</span>
        <span>{changes}{status.conflicts>0&&` · ${status.conflicts} conflict${status.conflicts===1?"":"s"}`}</span>
        {operationLabels[status.operation]&&<span>{operationLabels[status.operation]} in progress</span>}
      </div>
      <small>Last checked <time dateTime={new Date(status.updatedAt).toISOString()}>{dateFormat.format(status.updatedAt)}</time></small>
      {status.changesUpdatedAt>status.updatedAt&&<small>Changes checked <time dateTime={new Date(status.changesUpdatedAt).toISOString()}>
        {dateFormat.format(status.changesUpdatedAt)}</time></small>}
    </> : <small>Status unavailable. Open the project to check.</small>}
    {result&&<div className="workspace-sync-result" role="status">
      <span>{result.action==="pull"?"Pull":"Fetch"} · {result.state}{result.reason?` · ${result.reason}`:""}</span>
      {result.state==="failed"&&<button className="secondary" disabled={running} onClick={()=>onRetry(result.action,project.path)}>Retry</button>}
    </div>}
  </li>;
}

function WorkspaceSyncList({group,sync,open}) {
  const [selected,setSelected]=useState(()=>new Set(group.projects.map(p=>p.path)));
  const [pullPaths,setPullPaths]=useState(null);
  const paths=group.projects.filter(p=>selected.has(p.path)).map(p=>p.path);
  function start(action,targets=paths) {
    if(action==="pull") {setPullPaths(targets);return;}
    sync.run(targets,action);
  }
  function toggle(path,checked) {
    setSelected(current=>{const next=new Set(current);if(checked)next.add(path);else next.delete(path);return next;});
  }
  return <>
    <div className="workspace-sync-controls">
      <span>{paths.length} of {group.projects.length} selected</span>
      <button className="secondary" onClick={()=>setSelected(new Set(paths.length===group.projects.length?[]:group.projects.map(p=>p.path)))}>
        {paths.length===group.projects.length?"Clear selection":"Select all"}
      </button>
      <button className="secondary" disabled={sync.running||!paths.length} onClick={()=>start("fetch")}>Fetch selected</button>
      <button className="secondary" disabled={sync.running||!paths.length} onClick={()=>start("pull")}>Pull selected</button>
    </div>
    {pullPaths&&<div className="workspace-sync-confirm" role="group" aria-label="Confirm workspace pull">
      <span>Fast-forward {pullPaths.length} selected repositor{pullPaths.length===1?"y":"ies"}? Dirty or diverged worktrees will be skipped.</span>
      <button className="secondary" onClick={()=>setPullPaths(null)}>Cancel</button>
      <button className="primary" disabled={sync.running} onClick={()=>{sync.run(pullPaths,"pull");setPullPaths(null);}}>Confirm pull</button>
    </div>}
    <ul className="workspaces-status-list" aria-label="Repository status">
      {group.projects.map(project=><ProjectStatus key={project.path} project={project} onOpen={()=>open(project)}
        checked={selected.has(project.path)} onCheck={checked=>toggle(project.path,checked)}
        result={sync.results[project.path]} running={sync.running} onRetry={(action,path)=>start(action,[path])}/>)}
    </ul>
  </>;
}

export default function ManageWorkspaces({workspace,initialGroup,onSave,onRemove,onOpen,onClose,sync}) {
  const groups=orderedWorkspaces(workspace);
  const projects=workspaceProjects(workspace);
  const [selected,setSelected]=useState(initialGroup||workspace.activeGroup||groups[0]?.id||"");
  const [editing,setEditing]=useState(null);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const dialog=useRef(null);
  const group=groups.find(g=>g.id===selected)||groups[0];
  useEffect(()=>{dialog.current.showModal();},[]);

  function close() {
    dialog.current.close();
    onClose();
  }
  function open(project) {
    dialog.current.close();
    onOpen(group,project);
  }
  function edit(group) {
    setEditing({id:group?.id,label:group?.label||"",color:group?.color||"purple",favorite:!!group?.favorite,
      paths:group?.projects.map(p=>p.path)||[]});
  }
  function toggleProject(path,checked) {
    setEditing(draft=>({...draft,paths:checked?[...draft.paths,path]:draft.paths.filter(p=>p!==path)}));
  }
  function save(event) {
    event.preventDefault();
    const id=editing.id||`custom:${crypto.randomUUID()}`;
    onSave({...editing,id});
    setSelected(id);
    setEditing(null);
  }
  function remove() {
    onRemove(group.id);
    setSelected("");
    setConfirmDelete(false);
  }
  return <dialog ref={dialog} className="settings-dialog workspaces-dialog" aria-labelledby="manage-workspaces-title"
    onCancel={event=>{event.preventDefault();close();}}>
    <header className="merge-header">
      <div className="merge-icon"><LayoutGrid size={18}/></div>
      <h2 id="manage-workspaces-title">Manage workspaces</h2>
      <button className="icon-btn push-right" aria-label="Close workspaces" onClick={close}><X size={18}/></button>
    </header>
    {editing ? <form onSubmit={save}>
      <div className="settings-body">
        <label className="field-label">Workspace name<input autoFocus required maxLength={70} value={editing.label}
          onChange={event=>setEditing({...editing,label:event.target.value})}/></label>
        <label>Color<select value={editing.color} onChange={event=>setEditing({...editing,color:event.target.value})}>
          {Object.keys(WORKSPACE_COLORS).map(color=><option key={color} value={color}>{color[0].toUpperCase()+color.slice(1)}</option>)}
        </select></label>
        <label>Favorite workspace<input type="checkbox" checked={editing.favorite}
          onChange={event=>setEditing({...editing,favorite:event.target.checked})}/></label>
        <fieldset className="workspaces-projects">
          <legend>Projects</legend>
          {projects.length===0&&<p className="help-text">Connect a repository to add it to this workspace.</p>}
          {projects.map(project=><label key={project.path}>
            <span><strong>{project.name}</strong><small>{project.path}</small></span>
            <input type="checkbox" aria-label={project.path} checked={editing.paths.includes(project.path)}
              onChange={event=>toggleProject(project.path,event.target.checked)}/>
          </label>)}
        </fieldset>
      </div>
      <footer className="merge-footer">
        <button type="button" className="secondary" onClick={()=>setEditing(null)}>Cancel</button>
        <button className="primary" disabled={!editing.label.trim()}>Save workspace</button>
      </footer>
    </form> : <>
      <div className="settings-body">
        <div className="workspaces-picker">
          {group&&<label className="field-label">Workspace<select value={group.id} onChange={event=>{
            setSelected(event.target.value);setConfirmDelete(false);
          }}>
            {groups.map(g=><option key={g.id} value={g.id}>{g.favorite?"★ ":""}{g.label}</option>)}
          </select></label>}
          <button className="secondary" onClick={()=>edit(null)}><Plus size={15}/> New workspace</button>
        </div>
        {group?.custom&&<div className="workspaces-actions">
          {confirmDelete ? <><span>Delete {group.label}?</span>
            <button className="secondary" onClick={()=>setConfirmDelete(false)}>Cancel</button>
            <button className="secondary" onClick={remove}>Delete workspace</button>
          </> : <><button className="secondary" onClick={()=>edit(group)}>Edit workspace</button>
            <button className="secondary" onClick={()=>setConfirmDelete(true)}>Delete workspace</button></>}
        </div>}
        {group?.projects.length>0&&<WorkspaceSyncList key={group.id} group={group} sync={sync} open={open}/>}
        {group&&group.projects.length===0&&<p className="help-text">Edit this workspace to add connected projects.</p>}
      </div>
      <footer className="merge-footer">
        <button className="secondary" onClick={close}>Done</button>
        {group?.projects.length>0&&<button className="primary" onClick={()=>open()}>Open workspace</button>}
      </footer>
    </>}
  </dialog>;
}
