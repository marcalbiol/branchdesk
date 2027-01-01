import React, {useEffect,useState} from "react";
import {Archive, Plus, X} from "lucide-react";
import {request} from "./api";
import ShelfManager from "./ShelfManager";

export default function StashManager({repo,onChanged,createRequest=0,onCreateRequestHandled}) {
  const [entries,setEntries]=useState([]),[selected,setSelected]=useState(null),[patch,setPatch]=useState("");
  const [creating,setCreating]=useState(false),[message,setMessage]=useState(""),[untracked,setUntracked]=useState(false);
  const [confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    if(createRequest){setCreating(true);onCreateRequestHandled?.();}
  },[createRequest,onCreateRequestHandled]);
  async function load() {
    if(repo.demo)return;
    const list=await request(repo.path,"stash_list");setEntries(list);
    setSelected(s=>s&&list.some(e=>e.hash===s.hash&&e.reference===s.reference)?s:list[0]||null);
  }
  useEffect(()=>{setEntries([]);setSelected(null);setPatch("");setError("");load().catch(e=>setError(String(e)));},[repo.path,repo.demo]);
  useEffect(()=>{
    let live=true;setPatch("");
    if(!selected)return;
    if(repo.demo){setPatch("Example stash: "+selected.message);return;}
    request(repo.path,"stash_show","",JSON.stringify(selected)).then(r=>{if(live)setPatch(r.patch);}).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[selected,repo.path,repo.demo]);
  async function create(e) {
    e.preventDefault();setBusy(true);setError("");
    try {
      if(repo.demo){const entry={reference:"stash@{0}",hash:String(Date.now()),message:message||"Example stash"};
        setEntries(l=>[entry,...l.map((x,i)=>({...x,reference:`stash@{${i+1}}`}))]);setSelected(entry);}
      else {await request(repo.path,"stash_create","",JSON.stringify({message,untracked}));await load();await onChanged();}
      setCreating(false);setMessage("");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function run(action) {
    if(!selected)return;setBusy(true);setError("");
    try {
      if(repo.demo){if(action!=="apply"){const list=entries.filter(e=>e!==selected);setEntries(list);setSelected(list[0]||null);}}
      else {await request(repo.path,"stash_"+action,"",JSON.stringify(selected));await load();await onChanged();}
      setConfirm("");
    }catch(e){setError(String(e));await onChanged().catch(()=>{});setConfirm("");}finally{setBusy(false);}
  }
  return <section className="full-page">
    <ShelfManager key={repo.path} repo={repo} onChanged={onChanged}/>
    <button className="primary back-branches" onClick={()=>setCreating(true)}><Plus size={15}/> Create stash</button>
    {error&&<div className="empty-list" role="alert">{error}</div>}
    <div className="revision-inspector"><div className="panel-title"><Archive size={16}/> Stash list</div>
      {entries.length===0&&<div className="empty-list">No stashes in this repository.</div>}
      {entries.map(e=><button key={e.reference} className={"revision-file "+(selected?.reference===e.reference?"active":"")} onClick={()=>setSelected(e)}>
        <code>{e.reference}</code><span>{e.message}</span></button>)}
      {selected&&<><div className="stash-actions">{["apply","pop","drop"].map(a=><button className="secondary" disabled={busy} key={a} onClick={()=>setConfirm(a)}>{a[0].toUpperCase()+a.slice(1)}</button>)}</div>
        <pre className="stash-preview">{patch}</pre></>}
    </div>
    {(creating||confirm)&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true">
      <h2>{creating?"Create stash":confirm[0].toUpperCase()+confirm.slice(1)+" stash"}</h2>
      {creating?<form onSubmit={create}><p>Save current changes and restore the working tree.</p>
        <input placeholder="Stash message" value={message} onChange={e=>setMessage(e.target.value)}/>
        <label className="stash-check"><input type="checkbox" checked={untracked} onChange={e=>setUntracked(e.target.checked)}/> Include untracked files</label>
        <div><button type="button" className="secondary" onClick={()=>setCreating(false)}>Cancel</button><button className="primary" disabled={busy}>Create stash</button></div></form>:
        <><p>{confirm==="drop"?"Permanently remove this stash entry?":confirm==="pop"?"Apply this stash and remove it only if application succeeds?":"Apply this stash while keeping the entry?"}</p>
          <div><button className="secondary" onClick={()=>setConfirm("")}>Cancel</button><button className="primary" disabled={busy} onClick={()=>run(confirm)}>Confirm {confirm}</button></div></>}
    </section></div>}
  </section>;
}
