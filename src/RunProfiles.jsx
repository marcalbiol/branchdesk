import React,{useEffect,useImperativeHandle,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {invoke} from "@tauri-apps/api/core";
import {Play,Square,Plus,Pencil,Trash2,KeyRound} from "lucide-react";
import {parseRunProfile,profileForm} from "./runProfileModel.js";
import {readStored,writeStored} from "./workspace";
import "./run-profiles.css";

const STORAGE="branchdesk.runProfiles.v1";
export default function RunProfiles({repo,visible,onClose,controller,consoleVisible,onHideConsole,onRunningChange,dockHost}) {
  const [all,setAll]=useState(()=>readStored(STORAGE,{})),[runs,setRuns]=useState([]);
  const [form,setForm]=useState(null),[error,setError]=useState("");
  const [reference,setReference]=useState(""),[secret,setSecret]=useState(""),[secretMessage,setSecretMessage]=useState("");
  const current=useRef(runs);current.current=runs;
  const profiles=Array.isArray(all[repo.path])?all[repo.path]:[];
  useEffect(()=>{setForm(null);setError("");setSecret("");},[repo.path]);
  function persist(list) {
    const next={...all,[repo.path]:list};setAll(next);writeStored(STORAGE,next);
  }
  useEffect(()=>{
    let live=true,busy=false;
    async function poll(){
      if(busy)return;busy=true;
      try{
        const pending=current.current.filter(r=>r.status==="running");
        const results=await Promise.all(pending.map(async r=>{
          try{return [r.id,await invoke("run_snapshot",{id:r.id})];}
          catch(e){return [r.id,{finished:true,code:null,output:String(e)}];}
        }));
        if(live&&results.length)setRuns(list=>list.map(r=>{
          const s=results.find(([id])=>id===r.id)?.[1];
          return s?{...r,output:s.output,status:s.finished?(s.code===0?"success":"failed"):"running",code:s.code}:r;
        }));
      }finally{busy=false;}
    }
    const timer=setInterval(poll,700);return()=>{live=false;clearInterval(timer);};
  },[]);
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
  async function start(p) {
    setError("");const id=crypto.randomUUID();
    try {
      const {executable,args,cwd,env,secrets}=p;
      await invoke("run_start",{id,path:repo.path,profile:{executable,args,cwd,env,secrets}});
      setRuns(list=>[...list,{id,path:repo.path,project:repo.name,name:p.name,command:[executable,...args].join(" "),status:"running",output:""}]);
    }catch(e){setError(String(e));}
  }
  useImperativeHandle(controller,()=>({
    async startScript(packagePath,script,manager) {
      const id=crypto.randomUUID();
      await invoke("run_package_start",{id,path:repo.path,packagePath,script,manager});
      setRuns(list=>[...list,{id,path:repo.path,project:repo.name,name:script,
        packagePath,script,manager,command:manager+" run "+script+" · "+packagePath,status:"running",output:""}]);
    },
    stopScript(packagePath,script) {
      const run=current.current.findLast(r=>r.path===repo.path&&r.status==="running"&&r.packagePath===packagePath&&r.script===script);
      if(run)stop(run.id);
    },
  }));
  const activeRuns=runs.filter(r=>r.path===repo.path);
  useEffect(()=>{onRunningChange?.(runs.filter(r=>r.path===repo.path&&r.status==="running"&&r.packagePath)
    .map(({packagePath,script,manager})=>({packagePath,script,manager})));},[runs,repo.path,onRunningChange]);
  const renderOutput=r=><article className="run-output" key={r.id}>
    <header><b>{r.name}</b><span role="status">{r.status}{r.code==null?"":" · exit "+r.code}</span>
      {r.status==="running"?<button className="secondary run-stop" onClick={()=>stop(r.id)}><Square size={14}/> Stop</button>:
        <button className="secondary" onClick={()=>close(r.id)}>Close</button>}</header>
    <small>{r.command}</small><pre tabIndex={0}>{r.output||"Waiting for output…"}</pre>
  </article>;
  async function stop(id) {
    try{await invoke("run_stop",{id});}
    catch(e){setError(String(e));}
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
    </>}
    <h3>Run output</h3>
    {activeRuns.map(renderOutput)}
  </section>
  {consoleVisible&&!visible&&dockHost&&createPortal(<section className="run-console" aria-label="Run output">
    <header><b>Run</b><button className="secondary" onClick={onHideConsole}>Hide</button></header>
    {activeRuns.map(renderOutput)}
  </section>,dockHost)}</>;
}
