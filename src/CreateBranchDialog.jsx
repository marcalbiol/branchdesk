import React,{useState} from "react";
import {GitBranchPlus} from "lucide-react";

export default function CreateBranchDialog({onClose,onCreate}) {
  const [name,setName]=useState("");
  const [checkout,setCheckout]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function submit(event) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError("");
    try { await onCreate(name.trim(),checkout);onClose(); }
    catch(reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  return <div className="overlay"><section className="confirm-dialog create-branch-dialog" role="dialog" aria-modal="true" aria-label="Create branch">
    <h2><GitBranchPlus size={18}/> Create branch</h2>
    <p>Create a branch from the current branch.</p>
    <form className="create-branch-form" onSubmit={submit}>
      <label htmlFor="create-branch-name">Branch name</label>
      <input id="create-branch-name" autoFocus value={name} onChange={event=>setName(event.target.value)} placeholder="feature/my-change" required/>
      <label className="branch-check"><input type="checkbox" checked={checkout} onChange={event=>setCheckout(event.target.checked)}/> Check out branch after creating</label>
      {error&&<p role="alert">{error}</p>}
      <div className="branch-dialog-buttons">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="primary" disabled={busy||!name.trim()}>{busy?"Creating…":"Create branch"}</button>
      </div>
    </form>
  </section></div>;
}
