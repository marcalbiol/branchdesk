import React,{useEffect,useState} from 'react';
import {request} from './api';

export default function RepositoryExtensions({repo,onChanged}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [dialog,setDialog]=useState(null),[kind,setKind]=useState('feature'),[name,setName]=useState(''),[tag,setTag]=useState('');
  async function load(){setData(await request(repo.path,'extensions_status'));}
  useEffect(()=>{
    let active=true;setData(null);setError('');setDialog(null);
    if(!repo.demo)request(repo.path,'extensions_status').then(r=>{if(active)setData(r);}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[repo.path,repo.demo,repo.branch]);
  function confirm(action,arg=''){setError('');setName('');setTag('');setDialog({action,arg});}
  async function submit(event){
    event.preventDefault();if(!dialog||busy)return;setBusy(true);setError('');
    try{
      await request(repo.path,dialog.action,dialog.arg,JSON.stringify({confirmed:true,kind,name,tag}));
      setDialog(null);await load();await onChanged();
    }catch(e){setError(String(e));await load().catch(()=>{});}
    finally{setBusy(false);}
  }
  return <section className="repository-extensions">
    {repo.demo?<p>Open a local repository to use these tools.</p>:!data?<p>Loading repository tools…</p>:<>
      <h2>Submodules</h2>
      {!data.submodules.length&&<p>No submodules configured.</p>}
      {data.submodules.map(s=><div className="branch-card" key={s.path}><b>{s.path}</b>
        <span>{s.initialized?(s.dirty?'Local changes':s.head===s.expected?'Up to date':'Different revision'):'Not initialized'}</span>
        <button className="secondary" disabled={busy||s.dirty} onClick={()=>confirm('submodule_update',s.path)}>Initialize or update</button></div>)}
      <h2>Git LFS</h2>
      <p>{data.lfsVersion||'Git LFS is not installed.'}</p>
      {data.lfsVersion&&<><p>{data.lfsFiles?.files?.length||0} tracked LFS files</p>
        <button className="secondary" disabled={busy} onClick={()=>confirm('lfs_fetch')}>Fetch LFS objects</button>
        <button className="secondary" disabled={busy} onClick={()=>confirm('lfs_pull')}>Pull LFS objects</button></>}
      <h2>Git Flow</h2>
      <p>Current branch · {data.branch||'Detached HEAD'} · Base branches {data.flow.main} and {data.flow.develop}</p>
      <label>Flow type <select value={kind} onChange={e=>setKind(e.target.value)}>
        {['feature','release','hotfix'].map(k=><option key={k}>{k}</option>)}</select></label>
      <button className="secondary" disabled={busy} onClick={()=>confirm('flow_start')}>Start branch</button>
      <button className="secondary" disabled={busy||!data.branch?.startsWith(data.flow[kind])} onClick={()=>confirm('flow_finish')}>Finish current branch</button>
    </>}
    {error&&!dialog&&<p role="alert">{error}</p>}
    {dialog&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-label="Confirm repository operation">
      <h2>Confirm repository operation</h2><form onSubmit={submit}>
        <p>{dialog.action} {dialog.arg}</p>
        {dialog.action==='flow_start'&&<label>Branch name <input required value={name} onChange={e=>setName(e.target.value)}/></label>}
        {dialog.action==='flow_finish'&&kind!=='feature'&&<label>Release tag <input required value={tag} onChange={e=>setTag(e.target.value)}/></label>}
        {dialog.action==='flow_finish'&&<p>Merge into the configured base branches. The source branch is retained.</p>}
        {dialog.action.startsWith('lfs_')&&<p>This may contact the configured remote. Pull also updates working files.</p>}
        {dialog.action==='submodule_update'&&<p>This may contact the submodule remote.</p>}
        {error&&<p role="alert">{error}</p>}
        <button type="button" className="secondary" disabled={busy} onClick={()=>setDialog(null)}>Cancel</button>
        <button className="primary" disabled={busy}>Confirm</button>
      </form>
    </section></div>}
  </section>;
}
