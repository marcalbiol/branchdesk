import React,{useState} from "react";
import {readStored,writeStored} from "./workspace";
import {changeSavedFilter} from "./savedHistoryFilters";

export default function SavedHistoryFilters({repo,filters,references,onApply}){
  const key="branchdesk.savedHistoryFilters:"+repo.path;
  const [rows,setRows]=useState(()=>{const value=readStored(key,[]);return Array.isArray(value)?value:[];});
  const [editing,setEditing]=useState(null),[name,setName]=useState(""),[error,setError]=useState("");
  function change(action,data){
    try{
      const next=changeSavedFilter(rows,action,data);
      setRows(next);writeStored(key,next);setEditing(null);setName("");setError("");
    }catch(e){setError(String(e.message||e));}
  }
  function edit(id=null){setEditing({id});setName(rows.find(r=>r.id===id)?.name||"");setError("");}
  return <details className="saved-history-filters">
    <summary>Saved filters</summary>
    <div className="saved-history-list">
      {rows.map(row=>{
        const missing=row.filters.reference&&row.filters.reference!=="HEAD"&&!references.includes(row.filters.reference);
        return <div key={row.id}><button onClick={e=>{onApply(row.filters);e.currentTarget.closest("details").open=false;}}>{row.name}</button>
          {missing&&<small>Missing branch: {row.filters.reference}</small>}
          <span><button onClick={()=>edit(row.id)}>Rename</button>
          <button onClick={()=>change("update",{id:row.id,filters})}>Update</button>
          <button onClick={()=>change("delete",{id:row.id})}>Delete</button></span></div>;
      })}
      {!rows.length&&<small>No saved filters.</small>}
      {editing?<form onSubmit={e=>{e.preventDefault();change(editing.id?"rename":"add",
        {id:editing.id||crypto.randomUUID(),name,filters});}}>
        <label>Filter name<input autoFocus required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
        <button className="primary">Save</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button>
      </form>:<button onClick={()=>edit()}>Save current filters</button>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </details>;
}
