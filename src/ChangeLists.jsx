import React,{useState} from "react";
import {unassignedGroup} from "./changelists.js";

export default function ChangeLists({groups,active,onActive,onSave,onRemove}) {
  const [open,setOpen]=useState(false),[name,setName]=useState(""),[editing,setEditing]=useState(""),[error,setError]=useState("");
  function close(){setOpen(false);setName("");setEditing("");setError("");}
  function save(event){
    event.preventDefault();
    try {onSave(editing||crypto.randomUUID(),name);setEditing("");setName("");setError("");}
    catch(error){setError(error.message);}
  }
  return <div className="changelist-filter">
    <select aria-label="Filter by changelist" value={active} onChange={event=>onActive(event.target.value)}>
      <option value="">All changes</option>
      <option value={unassignedGroup}>Unassigned</option>
      {groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
    </select>
    <button className="secondary" onClick={()=>setOpen(true)}>Changelists</button>
    {open&&<div className="overlay" onMouseDown={close}>
      <section className="confirm-dialog changelist-manager" aria-label="Changelists" role="dialog" aria-modal="true"
        onMouseDown={event=>event.stopPropagation()} onKeyDown={event=>{
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close();}
        }}>
        <h2>Changelists</h2>
        <ul>{groups.map(group=><li key={group.id}>
          <span>{group.name}</span>
          <button onClick={()=>{setEditing(group.id);setName(group.name);setError("");}}>Rename</button>
          <button onClick={()=>{onRemove(group.id);if(editing===group.id){setEditing("");setName("");}}}>Remove group</button>
        </li>)}</ul>
        <form onSubmit={save}>
          <label>{editing?"Rename changelist":"New changelist"}<input autoFocus value={name} maxLength={80}
            onChange={event=>setName(event.target.value)}/></label>
          <button className="primary">{editing?"Save name":"Create"}</button>
          {editing&&<button type="button" className="secondary" onClick={()=>{setEditing("");setName("");setError("");}}>Cancel rename</button>}
        </form>
        {error&&<p role="alert">{error}</p>}
        <button className="secondary" onClick={close}>Close</button>
      </section>
    </div>}
  </div>;
}
