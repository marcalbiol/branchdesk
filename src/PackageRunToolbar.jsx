import React,{useState} from "react";
import {History,Play,Square,RotateCcw} from "lucide-react";
import {parseRunProfile} from "./runProfileModel.js";
import "./package-run.css";

export default function PackageRunToolbar({info,script,manager,onScript,onManager,onRun,onStop,onRestart,
  session,savedRuns,savedScript,onRecent,onSave}) {
  const [open,setOpen]=useState(false),[form,setForm]=useState(null),[error,setError]=useState("");
  const running=session?.status==="running";
  function edit(run) {
    setError("");
    setForm({...run,args:JSON.stringify(run.args||[]),env:JSON.stringify(run.env||{})});
  }
  function save() {
    try {
      const {args,env}=parseRunProfile({...form,name:"Script",executable:form.manager,cwd:".",secrets:"{}"});
      onSave({...form,args,env},"edit");
      setForm(null);
    }catch(error){setError(error.message);}
  }
  return <div className="package-run-toolbar" aria-label="Package scripts" title={info?.path}>
    {info?.scripts.length>0&&<>
    <span className="package-run-label">Scripts</span>
    <select aria-label="Package script" title={info.path} value={script} onChange={e=>onScript(e.target.value)}>
      {info.scripts.map(s=><option key={s}>{s}</option>)}
    </select>
    <select aria-label="Package manager" title="Package manager" value={manager} onChange={e=>onManager(e.target.value)}>
      <option value="">Manager…</option>
      {["npm","pnpm","yarn","bun"].map(m=><option key={m} value={m} disabled={!info.available.includes(m)}>{m}{info.available.includes(m)?"":" (missing)"}</option>)}
    </select>
    {running?<button className="icon-btn package-stop" aria-label={"Stop "+script} title={"Stop "+script} onClick={onStop}><Square size={16}/></button>:
      <button className="icon-btn package-play" aria-label={"Run "+script} title={"Run "+script+" · "+info.path}
        disabled={!script||!manager} onClick={()=>onRun(info.path,script,manager)}><Play size={17}/></button>}
    {session&&<button className="icon-btn package-restart" aria-label={"Restart "+script} title={`Restart ${script} · ${session.status}`}
      disabled={!manager} onClick={onRestart}><RotateCcw size={14}/></button>}
    </>}
    {savedRuns.length>0&&<button className="icon-btn" title="Recent and favorite scripts" aria-label="Recent and favorite scripts"
      aria-expanded={open} onClick={()=>{setOpen(!open);setForm(null);}}><History size={16}/></button>}
    {open&&<div className="overlay" onMouseDown={()=>setOpen(false)}><section className="confirm-dialog package-recent-dialog" role="dialog"
      aria-label="Recent and favorite scripts" aria-modal="true" onMouseDown={event=>event.stopPropagation()}
      onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();setOpen(false);}}}>
      <h2>Recent and favorite scripts</h2>
      {form?<div className="run-form">
        <label>Name<input autoFocus value={form.label} onChange={event=>setForm({...form,label:event.target.value})}/></label>
        <label>Manager<select value={form.manager} onChange={event=>setForm({...form,manager:event.target.value})}>
          {["npm","pnpm","yarn","bun"].map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Arguments (JSON array)<textarea value={form.args} onChange={event=>setForm({...form,args:event.target.value})}/></label>
        <label>Environment (non-sensitive JSON object)<textarea value={form.env} onChange={event=>setForm({...form,env:event.target.value})}/></label>
        {error&&<p role="alert">{error}</p>}
        <div><button className="primary" onClick={save}>Save</button><button className="secondary" onClick={()=>setForm(null)}>Cancel</button></div>
      </div>:<>
        <ul>{savedRuns.map(run=><li key={run.id}>
          <button autoFocus={run.id===savedScript?.id} className="secondary" onClick={()=>{onRecent(run);setOpen(false);}}>
            {run.label||run.script} · {run.packagePath} · {run.manager}
          </button>
          <button onClick={()=>onSave(run,"favorite")}>{run.favorite?"Unpin":"Pin"}</button>
          <button onClick={()=>edit(run)}>Edit</button>
          <button onClick={()=>onSave(run,"remove")}>Remove</button>
        </li>)}</ul>
        <button className="secondary" onClick={()=>setOpen(false)}>Close</button>
      </>}
    </section></div>}
  </div>;
}
