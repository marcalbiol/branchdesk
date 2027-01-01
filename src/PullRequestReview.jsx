import React,{useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';

const resources=['detail','commits','diff','checks'];
const labels={comment:'Comment',approve:'Approve',request_changes:'Request changes',merge:'Merge'};
export default function PullRequestReview({connection,id,onClose,onChanged}) {
  const [parts,setParts]=useState({}),[action,setAction]=useState(''),[body,setBody]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;setParts({});
    for(const resource of resources)invoke('hosting_request',{...connection,resource,id:Number(id)})
      .then(result=>{if(active)setParts(p=>({...p,[resource]:{data:result.data}}));})
      .catch(e=>{if(active)setParts(p=>({...p,[resource]:{error:String(e)}}));});
    return()=>{active=false;};
  },[connection,id]);
  const detail=parts.detail?.data,commits=parts.commits?.data;
  const commitList=Array.isArray(commits)?commits:commits?.values||[];
  const checks=parts.checks?.data;
  const checkList=checks?.statuses||checks?.values||[];
  const failed=checkList.some(c=>['failure','error','failed','stopped','timed_out','cancelled','action_required'].includes(String(c.conclusion||c.state||c.status||'').toLowerCase()));
  const conflict=detail?.mergeable===false||detail?.mergeable_state==='dirty'||detail?.conflict===true;
  const needsMessage=action==='comment'||(action==='request_changes'&&connection.provider!=='bitbucket');
  async function submit(event) {
    event.preventDefault();if(busy||!action)return;
    setBusy(true);setError('');try{
      await invoke('hosting_review',{...connection,id:Number(id),action,body,confirmed:true});
      onChanged();onClose();
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function section(name,content) {
    return <section><h3>{name}</h3>{parts[name]?.error?<p role="alert">{parts[name].error}</p>:
      !parts[name]?<p>Loading…</p>:content}</section>;
  }
  return <section className="pull-review" aria-label={`Review pull request ${id}`}>
    <header><h2>Review #{id}</h2><button className="secondary" disabled={busy} onClick={onClose}>Close review</button></header>
    {section('detail',<><h3>{detail?.title}</h3><p>{detail?.body||detail?.description?.raw||detail?.description||'No description.'}</p>
      {conflict&&<p role="alert">The provider reports a merge conflict.</p>}</>)}
    {section('checks',<><p>{failed?'Checks reported failures.':checks?.state||'Check status'}</p>
      {checkList.map((c,i)=><div key={i}>{c.context||c.name||c.key||'Check'} · {c.conclusion||c.state||c.status}</div>)}</>)}
    {section('commits',<ul>{commitList.map((c,i)=><li key={c.sha||c.hash||i}>{(c.commit?.message||c.message||'Commit').split('\n')[0]}</li>)}</ul>)}
    {section('diff',<pre>{parts.diff?.data||'No diff available.'}</pre>)}
    <div className="pull-review-actions">{Object.entries(labels).map(([name,label])=><button key={name} className="secondary"
      disabled={busy||(name==='merge'&&(conflict||failed||!detail))} onClick={()=>{setAction(name);setBody('');setError('');}}>{label}</button>)}</div>
    {action&&<form onSubmit={submit}><h3>Confirm {labels[action].toLowerCase()}</h3>
      <p>This action will be sent to {connection.provider} as {connection.account}.</p>
      {action!=='merge'&&!(action==='request_changes'&&connection.provider==='bitbucket')&&<label>Message <textarea value={body} onChange={e=>setBody(e.target.value)}
        required={needsMessage} maxLength={65536}/></label>}
      <button className="primary" disabled={busy||(needsMessage&&!body.trim())}>Confirm</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>setAction('')}>Cancel</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
