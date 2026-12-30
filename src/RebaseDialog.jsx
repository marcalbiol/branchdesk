import React,{useState} from "react";
import {request} from "./api";

export default function RebaseDialog({repo,onClose,onChanged}) {
  const [base,setBase]=useState("HEAD~1"),[plan,setPlan]=useState(null),[entries,setEntries]=useState([]);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[published,setPublished]=useState(false);
  async function preview(e) {
    e.preventDefault();setBusy(true);setError("");setPlan(null);setPublished(false);
    try {
      const p=await request(repo.path,"rebase_preview",base);
      setPlan(p);setEntries(p.commits.map(c=>({...c,action:"pick",message:c.subject})));
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function move(i,delta) {
    const next=[...entries];[next[i],next[i+delta]]=[next[i+delta],next[i]];setEntries(next);
  }
  function update(i,fields){setEntries(old=>old.map((e,k)=>i===k?{...e,...fields}:e));}
  let parent=false,valid=entries.length>0;
  for(const [index,entry] of entries.entries()){
    if(entry.action==="squash"&&["squash","fixup"].includes(entries[index+1]?.action))valid=false;
    if(["squash","fixup"].includes(entry.action)&&!parent)valid=false;
    if(["reword","squash"].includes(entry.action)&&!entry.message.trim())valid=false;
    if(entry.action!=="drop")parent=true;
  }
  valid=valid&&parent&&(!plan?.published||published);
  async function execute() {
    setBusy(true);setError("");
    try {
      await request(repo.path,"rebase_start","",JSON.stringify({base:plan.base,head:plan.head,entries,allowPublished:published}));
      await onChanged();onClose();
    }catch(e){
      setError(String(e)+" · Recovery ref: "+plan.backup);
      await onChanged().catch(()=>{});
      setPlan(null);
    }finally{setBusy(false);}
  }
  return <div className="overlay"><section role="dialog" aria-modal="true" aria-label="Interactive rebase" className="confirm-dialog rebase-dialog">
    <h2>Interactive rebase</h2><p>Choose an ancestor of HEAD to keep as the base. Merge commits are unsupported.</p>
    <form className="branch-form" onSubmit={preview}><input aria-label="Rebase base" value={base} onChange={e=>{setBase(e.target.value);setPlan(null);}} required/>
      <button className="secondary" disabled={busy}>Preview</button></form>
    {plan&&<><p>Recovery ref <code>{plan.backup}</code></p>
      <div className="rebase-list">{entries.map((c,i)=><div className="rebase-row" key={c.hash}>
        <code>{c.hash.slice(0,7)}</code><span>{c.subject}</span>
        <select aria-label={"Action for "+c.hash.slice(0,7)} value={c.action} onChange={e=>update(i,{action:e.target.value})}>
          {["pick","reword","squash","fixup","drop"].map(a=><option key={a}>{a}</option>)}</select>
        <button type="button" className="secondary" aria-label="Move up" disabled={!i} onClick={()=>move(i,-1)}>↑</button>
        <button type="button" className="secondary" aria-label="Move down" disabled={i===entries.length-1} onClick={()=>move(i,1)}>↓</button>
        {["reword","squash"].includes(c.action)&&<input aria-label="Commit message" value={c.message} onChange={e=>update(i,{message:e.target.value})}/>}
      </div>)}</div>
      {plan.published&&<label className="stash-check"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> I understand this rewrites published history</label>}
      <p>Rebasing rewrites commits. A recovery reference is created before starting.</p></>}
    {error&&<p role="alert">{error}</p>}
    <div><button className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
      {plan&&<button className="primary" disabled={!valid||busy||repo.demo} onClick={execute}>Confirm rebase</button>}</div>
  </section></div>;
}
