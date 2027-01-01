import React,{useEffect,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {readStored,writeStored} from "./workspace";
import {launchCompound,validateCompound} from "./compoundRuns";

const KEY="branchdesk.compoundProfiles.v1";
export default function CompoundProfiles({repo,profiles,runs,start,stop}) {
  const [all,setAll]=useState(()=>readStored(KEY,{})),[form,setForm]=useState(null),[error,setError]=useState("");
  const [sessions,setSessions]=useState([]),controllers=useRef(new Map());
  const groups=Array.isArray(all[repo.path])?all[repo.path]:[];
  useEffect(()=>{setForm(null);setError("");},[repo.path]);
  function persist(list){const next={...all,[repo.path]:list};setAll(next);writeStored(KEY,next);}
  function edit(g){setError("");setForm(g?{...g,env:JSON.stringify(g.env,null,2),steps:g.steps.map(s=>({...s,port:s.port??""}))}:
    {id:crypto.randomUUID(),name:"",mode:"sequential",env:"{}",steps:[]});}
  function save(){
    try {const group={id:form.id,...validateCompound(form,profiles)};
      persist([...groups.filter(g=>g.id!==group.id),group]);setForm(null);setError("");
    }catch(e){setError(String(e.message||e));}
  }
  function change(key,value){setForm(f=>({...f,[key]:value}));}
  function toggle(id,checked){change("steps",checked?[...form.steps,{profileId:id,port:""}]:form.steps.filter(s=>s.profileId!==id));}
  function move(i,delta){const steps=[...form.steps];[steps[i],steps[i+delta]]=[steps[i+delta],steps[i]];change("steps",steps);}
  async function launch(g){
    setError("");
    try {validateCompound(g,profiles);}catch(e){setError(String(e.message||e));return;}
    const key=crypto.randomUUID(), controller={cancelled:false,ids:[]};controllers.current.set(key,controller);
    setSessions(s=>[...s,{key,path:repo.path,name:g.name,services:[],starting:true}]);
    try {
      await launchCompound(g,{
        start:async(id,env)=>{
          const p=profiles.find(x=>x.id===id);
          if(!p||Object.keys(env).some(k=>Object.hasOwn(p.secrets||{},k)))throw Error("Missing profile or environment conflicts with a secret.");
          const runId=await start({...p,env:{...p.env,...env}},repo.path,repo.name,true);
          controller.ids.push(runId);return runId;
        },
        stop,probe:port=>invoke("run_port_probe",{port}),snapshot:id=>invoke("run_snapshot",{id}),
        sleep:ms=>new Promise(resolve=>setTimeout(resolve,ms)),cancelled:()=>controller.cancelled,
        notify:(id,status)=>setSessions(list=>list.map(s=>s.key===key?{...s,services:[...s.services.filter(x=>x.id!==id),{id,status}]}:s))
      });
      setSessions(list=>list.map(s=>s.key===key?{...s,starting:false}:s));
    }catch(e){
      setError(String(e.message||e));
      setSessions(list=>list.filter(s=>s.key!==key));controllers.current.delete(key);
    }
  }
  async function stopGroup(key){
    const c=controllers.current.get(key);if(!c)return;
    c.cancelled=true;
    const results=await Promise.allSettled(c.ids.map(stop));
    if(results.some(r=>r.status==="rejected"||r.value===false)){
      setError("Some services could not be stopped. Check Processes and retry.");return;
    }
    setSessions(list=>list.filter(s=>s.key!==key));controllers.current.delete(key);
  }
  if(repo.demo)return null;
  return <section className="compound-profiles">
    <div className="run-heading"><h3>Compound profiles</h3><button className="secondary" onClick={()=>edit()}>New compound profile</button></div>
    {error&&<p role="alert">{error}</p>}
    {form&&<div className="run-form" role="dialog" aria-label="Compound profile">
      <label>Name<input value={form.name} onChange={e=>change("name",e.target.value)}/></label>
      <label>Start order<select value={form.mode} onChange={e=>change("mode",e.target.value)}>
        <option value="sequential">Sequential</option><option value="parallel">Parallel</option></select></label>
      <label>Shared environment (JSON)<textarea value={form.env} onChange={e=>change("env",e.target.value)}/></label>
      {profiles.map(p=><label key={p.id}><input type="checkbox" checked={form.steps.some(s=>s.profileId===p.id)}
        onChange={e=>toggle(p.id,e.target.checked)}/> {p.name}</label>)}
      {form.steps.map((s,i)=><div className="run-row" key={s.profileId}>
        <span>{profiles.find(p=>p.id===s.profileId)?.name||"Missing profile"}</span>
        <label>Loopback readiness port<input type="number" min="1" max="65535" placeholder="Optional" value={s.port}
          onChange={e=>change("steps",form.steps.map((x,n)=>n===i?{...x,port:e.target.value}:x))}/></label>
        <button disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button disabled={i===form.steps.length-1} onClick={()=>move(i,1)}>↓</button>
      </div>)}
      <div><button className="primary" onClick={save}>Save compound profile</button>
        <button className="secondary" onClick={()=>setForm(null)}>Cancel</button></div>
    </div>}
    {groups.map(g=><article className="run-row" key={g.id}><div><b>{g.name}</b><small>{g.mode} · {g.steps.length} services</small></div>
      <button className="secondary" onClick={()=>launch(g)}>Start</button>
      <button className="secondary" onClick={()=>edit(g)}>Edit</button>
      <button className="secondary" onClick={()=>persist(groups.filter(x=>x.id!==g.id))}>Delete</button></article>)}
    {sessions.filter(s=>s.path===repo.path).map(s=><article className="run-output" key={s.key}>
      <header><b>{s.name}</b><span>{s.starting?"Starting":"Started"}</span>
        <button className="secondary" onClick={()=>stopGroup(s.key)}>Stop group</button></header>
      {s.services.map(service=>{const r=runs.find(x=>x.id===service.id);return <div key={service.id}>
        {r?.name||"Service"} · {r&&r.status!=="running"?r.status:service.status}
        {r?.status==="running"&&<button className="secondary" onClick={()=>stop(r.id)}>Stop</button>}</div>;})}
    </article>)}
  </section>;
}
