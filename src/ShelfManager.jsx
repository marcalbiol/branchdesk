import React,{useEffect,useState} from "react";
import {Archive,Plus} from "lucide-react";
import {request} from "./api";
import {shelfFiles,shelfHunks,shelfPreview} from "./shelfSelection";

export default function ShelfManager({repo,onChanged}) {
  const [shelves,setShelves]=useState([]),[changes,setChanges]=useState([]);
  const [mode,setMode]=useState(""),[files,setFiles]=useState([]),[selection,setSelection]=useState({});
  const [id,setId]=useState(""),[name,setName]=useState(""),[preview,setPreview]=useState(null);
  const [paths,setPaths]=useState({}),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const call=(action,data={})=>request(repo.path,action,"",JSON.stringify(data));
  async function reload(){
    const [list,status]=await Promise.all([call("shelf_list"),request(repo.path,"worktree_status")]);
    setShelves(list);setChanges(status.changes||[]);
  }
  useEffect(()=>{
    setShelves([]);setChanges([]);setMode("");setError("");
    if(repo.demo)return;
    let live=true;
    Promise.all([call("shelf_list"),request(repo.path,"worktree_status")])
      .then(([list,status])=>{if(live){setShelves(list);setChanges(status.changes||[]);}})
      .catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo]);
  function reset(){setMode("");setPreview(null);setError("");setFiles([]);setSelection({});setPaths({});}
  async function start(){
    reset();setBusy(true);
    try {const status=await request(repo.path,"worktree_status");setChanges(status.changes||[]);setName("");setMode("choose");}
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function loadSelection(){
    setBusy(true);setError("");
    try {
      const selected=Object.keys(paths).filter(p=>paths[p]);
      const result=await call("shelf_preview",{files:selected.map(path=>({path}))});
      setFiles(result.files);setSelection(Object.fromEntries(result.files.map(f=>[f.path,null])));setMode("save");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function openShelf(s){
    reset();setBusy(true);
    try {
      const result=await call("shelf_read",{id:s.id});
      setId(s.id);setName(s.name);setFiles(result.files);
      setSelection(Object.fromEntries(result.files.map(f=>[f.path,null])));setMode("restore");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function toggleFile(path,checked){
    setSelection(old=>{const next={...old};if(checked)next[path]=null;else delete next[path];return next;});setPreview(null);
  }
  function toggleHunk(f,i,checked){
    setSelection(old=>{
      const selected=old[f.path]===null?shelfHunks(f.patch).map((_,n)=>n):old[f.path]||[];
      const next=checked?[...selected,i]:selected.filter(n=>n!==i);
      const result={...old};if(next.length)result[f.path]=next;else delete result[f.path];return result;
    });setPreview(null);
  }
  async function inspect(){
    setBusy(true);setError("");
    try {
      const chosen=shelfFiles(files,selection,true);
      if(mode==="save"){setPreview({patch:shelfPreview(files,selection)});}
      else {const r=await call("shelf_restore_preview",{id,files:chosen});setPreview(r);}
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function execute(){
    setBusy(true);setError("");
    try {
      if(mode==="save")await call("shelf_save",{name,files:shelfFiles(files,selection,true)});
      else {await call("shelf_restore",{id,files:shelfFiles(files,selection),confirmed:true});await onChanged();}
      reset();await reload();
    }catch(e){setError(String(e));setPreview(null);}finally{setBusy(false);}
  }
  if(repo.demo)return null;
  const count=Object.keys(selection).length;
  return <div className="revision-inspector shelf-manager">
    <div className="panel-title"><Archive size={16}/> Shelves</div>
    <button className="secondary" disabled={busy} onClick={start}><Plus size={15}/> Shelve selected changes</button>
    {error&&<p role="alert">{error}</p>}
    {shelves.length===0&&<div className="empty-list">No shelves for this worktree.</div>}
    {shelves.map(s=><button key={s.id} className="revision-file" disabled={busy} onClick={()=>openShelf(s)}>
      <span>{s.name}</span><small>{new Date(s.created).toLocaleString()} · {s.files.length} files</small></button>)}
    {mode&&<div className="overlay"><section className="confirm-dialog shelf-dialog" role="dialog" aria-modal="true">
      <h2>{mode==="choose"?"Select changes":mode==="save"?"Save shelf":`Unshelve · ${name}`}</h2>
      {mode==="choose"?<>
        <p>Choose files to preview. Sensitive files, links and binary changes are excluded.</p>
        <div className="shelf-scroll">{changes.map(c=><label className="stash-check" key={c.path}>
          <input type="checkbox" checked={!!paths[c.path]} onChange={e=>setPaths({...paths,[c.path]:e.target.checked})}/>{c.path}</label>)}</div>
        <button className="primary" disabled={busy||!Object.values(paths).some(Boolean)} onClick={loadSelection}>Preview files</button>
      </>:<>
        {mode==="save"&&<input placeholder="Shelf name" value={name} onChange={e=>setName(e.target.value)}/>}
        <p>{mode==="save"?"Save a copy of the selected changes. The index and working tree stay unchanged.":"Apply selected changes to the working tree only. The shelf remains available."}</p>
        <div className="shelf-scroll">{files.map(f=><div key={f.path}>
          <label className="stash-check"><input type="checkbox" checked={Object.hasOwn(selection,f.path)}
            onChange={e=>toggleFile(f.path,e.target.checked)}/>{f.path}</label>
          {!f.whole_only&&Object.hasOwn(selection,f.path)&&shelfHunks(f.patch).map((h,i)=><label className="stash-check" key={i}>
            <input type="checkbox" checked={selection[f.path]===null||selection[f.path]?.includes(i)}
              onChange={e=>toggleHunk(f,i,e.target.checked)}/><code>{h}</code></label>)}
          <details><summary>View patch</summary><pre className="stash-preview">{f.patch}</pre></details>
        </div>)}</div>
        {preview?.error&&<p role="alert">Cannot apply cleanly. Resolve the conflicting changes and retry. {preview.error}</p>}
        {preview?.patch&&<details open><summary>Selected patch</summary><pre className="stash-preview">{preview.patch}</pre></details>}
        {!preview?<button className="primary" disabled={busy||!count} onClick={inspect}>Review selection</button>:
          <button className="primary" disabled={busy||!!preview.error||!count||(mode==="save"&&!name.trim())} onClick={execute}>
            {mode==="save"?"Confirm copy":"Confirm restore"}</button>}
      </>}
      {error&&<p role="alert">{error}</p>}
      <button className="secondary" disabled={busy} onClick={reset}>Cancel</button>
    </section></div>}
  </div>;
}
