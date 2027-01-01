import React,{useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {readStored,writeStored} from './workspace';

const storage='branchdesk.hostingConnections.v1';
const bases={github:'https://api.github.com',bitbucket:'https://api.bitbucket.org/2.0',gitea:'https://git.example.com/api/v1'};
const key=c=>JSON.stringify([c.provider,c.base,c.account]);
export default function HostingConnections({repo,connection,onConnection,detected}) {
  const [accounts,setAccounts]=useState(()=>readStored(storage,[]));
  const [form,setForm]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [owner,setOwner]=useState(connection?.owner||detected?.workspace||''),[repository,setRepository]=useState(connection?.repo||detected?.repository||'');
  const [selected,setSelected]=useState(connection?key(connection):''),[resource,setResource]=useState('actions');
  const [number,setNumber]=useState(''),[result,setResult]=useState(null);
  function persist(next){setAccounts(next);writeStored(storage,next);}
  async function save(event){
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    try{
      const {provider,account,token}=form,base=form.base.trim().replace(/\/+$/,'');
      const metadata={provider,base,account:account.trim()};
      await invoke('hosting_account_set',{...metadata,token});
      persist([...accounts.filter(c=>key(c)!==key(metadata)),metadata]);setSelected(key(metadata));setForm(null);
    }catch(e){setError(String(e));setForm(f=>f?{...f,token:''}:f);}finally{setBusy(false);}
  }
  async function remove(){
    const account=accounts.find(c=>key(c)===selected);if(!account||busy)return;
    setBusy(true);setError('');try{
      await invoke('hosting_account_delete',account);persist(accounts.filter(c=>key(c)!==selected));
      if(connection&&key(connection)===selected)onConnection(null);setSelected('');setResult(null);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function connect(){
    const account=accounts.find(c=>key(c)===selected);
    if(!account||!owner.trim()||!repository.trim()){setError('Select an account and enter the repository owner and name.');return;}
    setError('');setResult(null);onConnection({...account,owner:owner.trim(),repo:repository.trim()});
  }
  async function read(){
    if(!connection||busy)return;setBusy(true);setError('');setResult(null);
    try{setResult(await invoke('hosting_request',{...connection,resource,id:resource==='reviews'?Number(number):null}));}
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const change=(name,value)=>setForm(f=>({...f,[name]:value}));
  return <details className="hosting-connections"><summary>Hosting connections</summary>
    <p>Choose an account explicitly for {repo.name}. Tokens are stored in the system credential store.</p>
    <label>Account <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select account</option>
      {accounts.map(c=><option key={key(c)} value={key(c)}>{c.provider} · {c.account} · {c.base}</option>)}</select></label>
    <label>Owner <input value={owner} onChange={e=>setOwner(e.target.value)}/></label>
    <label>Repository <input value={repository} onChange={e=>setRepository(e.target.value)}/></label>
    <button className="secondary" onClick={connect}>Use account</button>
    <button className="secondary" disabled={!selected||busy} onClick={remove}>Remove account</button>
    {connection&&<><p>Connected as {connection.account} · {connection.owner}/{connection.repo}</p>
      <button className="secondary" onClick={()=>{onConnection(null);setResult(null);}}>Disconnect</button>
      <label>Resource <select value={resource} onChange={e=>{setResource(e.target.value);setResult(null);}}>
        {['actions','issues','reviews'].map(r=><option key={r}>{r}</option>)}</select></label>
      {resource==='reviews'&&<label>Pull request number <input type="number" min="1" value={number} onChange={e=>setNumber(e.target.value)}/></label>}
      <button className="secondary" disabled={busy||(resource==='reviews'&&!(Number(number)>0))} onClick={read}>Load resource</button>
      {result&&<pre>{JSON.stringify(result,null,2)}</pre>}
    </>}
    {!form?<button className="secondary" onClick={()=>{setError('');setForm({provider:'github',base:bases.github,account:'',token:''});}}>Add account</button>:
      <form onSubmit={save}>
        <label>Provider <select value={form.provider} onChange={e=>setForm(f=>({...f,provider:e.target.value,base:bases[e.target.value],token:''}))}>
          {Object.keys(bases).map(p=><option key={p}>{p}</option>)}</select></label>
        <label>API base URL <input required type="url" value={form.base} onChange={e=>change('base',e.target.value)}/></label>
        <label>Account name <input required value={form.account} onChange={e=>change('account',e.target.value)}/></label>
        <label>Access token <input required type="password" autoComplete="off" value={form.token} onChange={e=>change('token',e.target.value)}/></label>
        <button className="secondary" disabled={busy} type="submit">Save account</button>
        <button className="secondary" type="button" onClick={()=>setForm(null)}>Cancel</button>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
