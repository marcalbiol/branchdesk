import React,{useState} from "react";
import {GitFork,Plus} from "lucide-react";
import {redactLog} from "./operationLog";

export default function RemoteTools({repo,onAdd,onAction}) {
  const [dialog,setDialog]=useState(null),[url,setUrl]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const remotes=repo.remoteDetails||[];
  function start(action,name) {setDialog({action,name});setUrl("");setError("");}
  async function submit(e) {
    e.preventDefault();if(!dialog||busy)return;
    setBusy(true);setError("");
    try {await onAction(dialog.action,dialog.name,url);setDialog(null);}
    catch(e){setError(redactLog(e));}finally{setBusy(false);}
  }
  async function fetchRemote(name) {
    setBusy(true);setError("");
    try {await onAction("remote_fetch",name,"");}
    catch(e){setError(redactLog(e));}finally{setBusy(false);}
  }
  return <section className="remote-tools">
    <button className="primary back-branches" disabled={repo.demo} onClick={onAdd}><Plus size={15}/> Add remote</button>
    {!remotes.length&&<p>No Git remotes configured for this repository.</p>}
    {remotes.map(remote=><div className="branch-card remote-card" key={remote.name}>
      <GitFork size={16}/><b>{remote.name}</b><code>{redactLog(remote.url)}</code>
      <div className="branch-actions"><button className="secondary" disabled={busy} onClick={()=>fetchRemote(remote.name)}>Fetch</button>
      <button className="secondary" onClick={()=>start("remote_set_url",remote.name)}>Edit fetch URL</button>
      <button className="secondary" onClick={()=>start("remote_remove",remote.name)}>Remove</button></div>
    </div>)}
    {error&&!dialog&&<p role="alert">{error}</p>}
    {dialog&&<div className="overlay"><section role="dialog" aria-modal="true" aria-label={dialog.action==="remote_remove"?"Remove remote":"Edit fetch URL"} className="confirm-dialog">
      <h2>{dialog.action==="remote_remove"?"Remove remote":"Edit fetch URL"}</h2>
      <form onSubmit={submit}>
        {dialog.action==="remote_remove"?<p>Remove {dialog.name} and its remote-tracking references from this repository?</p>:
          <label>New fetch URL<input required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://github.com/org/project.git"/></label>}
        {error&&<p role="alert">{error}</p>}
        <div><button type="button" className="secondary" disabled={busy} onClick={()=>setDialog(null)}>Cancel</button>
        <button className="primary" disabled={busy}>{dialog.action==="remote_remove"?"Remove remote":"Save URL"}</button></div>
      </form>
    </section></div>}
  </section>;
}
