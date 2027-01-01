import React,{useEffect,useImperativeHandle,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Play,Square,Plus,Pencil,Trash2,KeyRound,RotateCcw} from "lucide-react";
import {parseRunProfile,profileForm} from "./runProfileModel.js";
import {readStored,writeStored} from "./workspace";
import CompoundProfiles from "./CompoundProfiles";
import "./run-profiles.css";

const STORAGE="branchdesk.runProfiles.v1";
export default function RunProfiles({repo,visible,onClose,onRunningChange,packageSessions,terminalController,onShowTerminal,controller}) {
  const [all,setAll]=useState(()=>readStored(STORAGE,{})),[runs,setRuns]=useState([]);
  const [form,setForm]=useState(null),[error,setError]=useState("");
  const [reference,setReference]=useState(""),[secret,setSecret]=useState(""),[secretMessage,setSecretMessage]=useState("");
  const [allWorktrees,setAllWorktrees]=useState(false),[now,setNow]=useState(Date.now);
  const current=useRef(runs);current.current=runs;
  const profiles=Array.isArray(all[repo.path])?all[repo.path]:[];
  useImperativeHandle(controller,()=>({
    profiles:()=>profiles,
    start(id) {
      const profile=profiles.find(item=>item.id===id);
      if(!profile)throw Error("Run configuration is unavailable.");
      return start(profile,repo.path,repo.name,true);
    }
  }));
  useEffect(()=>{setForm(null);setError("");setSecret("");},[repo.path]);
  function persist(list) {
    const next={...all,[repo.path]:list};setAll(next);writeStored(STORAGE,next);
  }
  const runningCount=runs.filter(r=>r.status==="running").length;
  useEffect(()=>onRunningChange(runningCount),[runningCount,onRunningChange]);
  useEffect(()=>{
    if(!runningCount)return;
    let live=true,busy=false;
    async function poll(){
      if(busy)return;busy=true;
      try{
        const pending=current.current.filter(r=>r.status==="running");
        const results=await Promise.all(pending.map(async r=>{
          try{return [r.id,await invoke("run_snapshot",{id:r.id})];}
          catch(e){return [r.id,{finished:true,code:null,output:String(e)}];}
        }));
        if(live&&results.length){
          const checkedAt=Date.now();
          setNow(checkedAt);
          setRuns(list=>list.map(r=>{
          const s=results.find(([id])=>id===r.id)?.[1];
          if(!s||r.status!=="running")return r;
          return {...r,output:s.output,status:s.finished?(r.stopping?"stopped":s.code===0?"success":"failed"):"running",
            code:s.code,endedAt:s.finished?checkedAt:null};
        }));
        }
      }finally{busy=false;}
    }
    const timer=setInterval(poll,700);return()=>{live=false;clearInterval(timer);};
  },[runningCount>0]);
  const packageRunning=packageSessions.some(run=>run.status==="running");
  useEffect(()=>{
    if(!visible||!packageRunning)return;
    setNow(Date.now());
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return()=>clearInterval(timer);
  },[visible,packageRunning]);
  function edit(p) {setError("");setSecret("");setSecretMessage("");setReference("");setForm({id:p?.id||crypto.randomUUID(),...profileForm(p)});}
  function save() {
    try {
      const p={id:form.id,...parseRunProfile(form)};
      persist([...profiles.filter(x=>x.id!==p.id),p]);setForm(null);setError("");
    }catch(e){setError(String(e.message||e));}
  }
  async function secretAction(remove=false) {
    setSecretMessage("");
    try {
      await invoke(remove?"run_secret_delete":"run_secret_set",remove?{reference}:{reference,value:secret});
      setSecret("");setSecretMessage(remove?"Secret deleted from system store.":"Secret saved to system store.");
    }catch(e){setSecretMessage(String(e));}
  }
  async function start(p,path=repo.path,project=repo.name,propagate=false) {
    setError("");const id=crypto.randomUUID();
    try {
      const {executable,args,cwd,env,secrets}=p;
      await invoke("run_start",{id,path,profile:{executable,args,cwd,env,secrets}});
      const startedAt=Date.now();
      setNow(startedAt);
      setRuns(list=>[...list,{id,path,project,name:p.name,profileId:p.id,command:[executable,...args].join(" "),
        status:"running",output:"",startedAt}]);
      return id;
    }catch(e){if(propagate)throw e;setError(String(e));}
  }
  const inScope=run=>allWorktrees||run.path===repo.path;
  const activeRuns=runs.filter(inScope);
  const displayStatus=run=>`${run.status} · ${Math.max(0,Math.floor(((run.endedAt??now)-run.startedAt)/1000))}s${run.code==null?"":" · exit "+run.code}`;
  async function restart(run) {
    const profile=all[run.path]?.find(item=>item.id===run.profileId);
    if(!profile)return;
    if(run.status==="running"&&!await stop(run.id))return;
    await close(run.id);
    await start(profile,run.path,run.project);
  }
  const renderOutput=r=><article className="run-output" key={r.id}>
    <header><b>{r.name}</b><span role="status">{displayStatus(r)}</span>
      {r.status==="running"?<button className="secondary run-stop" onClick={()=>stop(r.id)}><Square size={14}/> Stop</button>:
        <button className="secondary" onClick={()=>close(r.id)}>Close</button>}
      <button className="secondary" disabled={!all[r.path]?.some(p=>p.id===r.profileId)||r.stopping&&r.status==="running"}
        onClick={()=>restart(r)}><RotateCcw size={14}/> Restart</button></header>
    <small>{r.project} · {r.path}</small>
    <small>{r.command}</small><pre tabIndex={0}>{r.output||"Waiting for output…"}</pre>
  </article>;
  async function stop(id) {
    setRuns(list=>list.map(r=>r.id===id?{...r,stopping:true}:r));
    try {await invoke("run_stop",{id});return true;}
    catch(e){
      setRuns(list=>list.map(r=>r.id===id?{...r,stopping:false}:r));
      setError(String(e));return false;
    }
  }
  async function close(id) {
    try{await invoke("run_release",{id});setRuns(list=>list.filter(r=>r.id!==id));}
    catch(e){setError(String(e));}
  }
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));
  return <><section className="run-profiles" aria-label="Run configurations" hidden={!visible}>
    <button className="secondary run-close" onClick={()=>{setForm(null);setSecret("");onClose();}}>Close</button>
    {repo.demo?<p>Open a local repository to configure execution.</p>:<>
      <div className="run-heading"><div><h2>Run configurations</h2><p>Commands for {repo.name}. Start a process explicitly.</p></div>
        <button className="secondary" onClick={()=>edit()}><Plus size={16}/> New configuration</button></div>
      {error&&<p role="alert">{error}</p>}
      {form&&<div className="run-form" role="dialog" aria-label="Edit run configuration">
        <h3>Execution configuration</h3>
        <label>Name<input value={form.name} onChange={e=>change("name",e.target.value)}/></label>
        <label>Type<select value={form.kind} onChange={e=>change("kind",e.target.value)}>
          {["build","test","install","start"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Manager<select value={form.manager} onChange={e=>{const manager=e.target.value;setForm(f=>({...f,manager,executable:manager==="custom"?f.executable:manager}));}}>
          {["custom","npm","pnpm","yarn","bun","cargo","python","maven"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Executable<input placeholder="npm" value={form.executable} onChange={e=>change("executable",e.target.value)}/></label>
        <label>Arguments (JSON array)<textarea value={form.args} onChange={e=>change("args",e.target.value)}/></label>
        <label>Working directory (relative to worktree)<input value={form.cwd} onChange={e=>change("cwd",e.target.value)}/></label>
        <label>Environment (non-sensitive JSON object)<textarea value={form.env} onChange={e=>change("env",e.target.value)}/></label>
        <label>Secret references (environment variable to system-store name)<textarea value={form.secrets} onChange={e=>change("secrets",e.target.value)}/></label>
        <details><summary><KeyRound size={15}/> System secret store</summary>
          <label>Reference<input value={reference} onChange={e=>setReference(e.target.value)}/></label>
          <label>Secret value<input type="password" autoComplete="new-password" value={secret} onChange={e=>setSecret(e.target.value)}/></label>
          <button className="secondary" disabled={!reference||!secret} onClick={()=>secretAction()}>Save secret</button>
          <button className="secondary" disabled={!reference} onClick={()=>secretAction(true)}>Delete secret</button>
          {secretMessage&&<p role="status">{secretMessage}</p>}
        </details>
        <div><button className="primary" onClick={save}>Save configuration</button>
          <button className="secondary" onClick={()=>{setForm(null);setSecret("");setError("");}}>Cancel</button></div>
      </div>}
      <div className="run-list">{profiles.map(p=><article key={p.id} className="run-row">
        <div><b>{p.name}</b><small>{p.kind} · {p.executable} {p.args.join(" ")} · {p.cwd}</small></div>
        <button className="secondary" aria-label={"Start "+p.name} onClick={()=>start(p)}><Play size={15}/> Start</button>
        <button className="icon-btn" aria-label={"Edit "+p.name} onClick={()=>edit(p)}><Pencil size={15}/></button>
        <button className="icon-btn" aria-label={"Delete "+p.name} onClick={()=>persist(profiles.filter(x=>x.id!==p.id))}><Trash2 size={15}/></button>
      </article>)}</div>
      {!profiles.length&&!form&&<p>No configurations for this worktree.</p>}
      <CompoundProfiles repo={repo} profiles={profiles} runs={runs} start={start} stop={stop}/>
    </>}
    <div className="run-heading"><h3>Processes</h3>
      <label><input type="checkbox" checked={allWorktrees} onChange={e=>setAllWorktrees(e.target.checked)}/> All worktrees</label></div>
    {packageSessions.filter(inScope).map(run=><article key={run.id} className="run-output">
      <header><b>{run.script}</b><span role="status">{displayStatus(run)}</span>
        {run.status==="running"?<button className="secondary" onClick={()=>terminalController.current?.stop(run.id)}><Square size={14}/> Stop</button>:
          <button className="secondary" onClick={()=>terminalController.current?.close(run.id)}>Close</button>}
        <button className="secondary" onClick={()=>{terminalController.current?.restart(run.id);onShowTerminal();}}><RotateCcw size={14}/> Restart</button>
        <button className="secondary" onClick={()=>{terminalController.current?.show(run.id);onShowTerminal();}}>Show output</button>
      </header><small>{run.project} · {run.path} · {run.packagePath} · {run.manager} run {run.script}</small>
    </article>)}
    {activeRuns.map(renderOutput)}
  </section></>;
}
