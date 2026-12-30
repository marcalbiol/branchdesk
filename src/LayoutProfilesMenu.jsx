import React,{useState} from "react";
import {readStored,writeStored} from "./workspace";
import {applyPanels,capturePanels,updateNamedLayouts} from "./namedLayouts";
import {normalizeLayout} from "./workspaceLayout";

export default function LayoutProfilesMenu({layout,setLayout}){
  const key="branchdesk.namedLayouts";
  const [rows,setRows]=useState(()=>{const v=readStored(key,[]);return Array.isArray(v)?v:[];});
  const [editing,setEditing]=useState(null),[name,setName]=useState(""),[error,setError]=useState("");
  function change(action,data){
    try{
      const next=updateNamedLayouts(rows,action,{...data,layout,panels:capturePanels()});
      setRows(next);writeStored(key,next);setEditing(null);setName("");setError("");
    }catch(e){setError(String(e.message||e));}
  }
  function edit(id=null){setEditing({id});setName(rows.find(r=>r.id===id)?.name||"");setError("");}
  function apply(row){setLayout(normalizeLayout(row.layout));applyPanels(row.panels||{},true);}
  return <section className="named-layouts" aria-label="Saved layouts">
    <span className="layout-caption">Saved layouts</span>
    {rows.map(row=><div key={row.id} className="named-layout-row">
      <button onClick={()=>apply(row)}>{row.name}</button><span>
        <button onClick={()=>edit(row.id)}>Rename</button>
        <button onClick={()=>change("update",{id:row.id})}>Update</button>
        <button onClick={()=>change("delete",{id:row.id})}>Delete</button></span>
    </div>)}
    {editing?<form onSubmit={e=>{e.preventDefault();change(editing.id?"rename":"add",{id:editing.id||crypto.randomUUID(),name});}}>
      <label>Layout name<input autoFocus required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button className="primary">Save</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button>
    </form>:<button onClick={()=>edit()}>Save current layout</button>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
