import React,{useState} from "react";
import {request} from "./api";

const titles={create:"Create branch from here",rename:"Rename branch",delete:"Delete branch",
  force_delete:"Force delete branch",tag:"Create tag",worktree:"Add worktree",push:"Push branch",
  upstream:"Set upstream",remote_delete:"Delete remote branch",rebase:"Rebase current branch",
  reset:"Reset current branch",unset_upstream:"Remove upstream",pull:"Pull branch",
  fetch:"Fetch remote branch",merge_current:"Checkout and merge",rebase_onto_current:"Checkout and rebase"};

export default function BranchActionDialog({action,branch,info,repo,onClose,onDone,onRefresh}) {
  const [name,setName]=useState(""),[remote,setRemote]=useState(info?.remote||info?.remotes?.[0]||"");
  const [destination,setDestination]=useState(info?.remoteRef?.replace(/^refs\/heads\//,"")||branch);
  const [upstream,setUpstream]=useState(info?.upstream||""),[setTracking,setSetTracking]=useState(!info?.upstream);
  const [ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const needsName=["create","rename","tag","worktree"].includes(action);
  const remoteAction=["push","remote_delete","fetch"].includes(action);
  async function submit(e) {
    e.preventDefault();if(busy)return;
    setBusy(true);setError("");
    try {
      let cmd,arg=branch,value="";
      switch(action){
        case "create":cmd="branch_create";arg=name;value=branch;break;
        case "rename":cmd="branch_rename";value=name;break;
        case "delete":cmd="branch_delete";break;
        case "force_delete":cmd="branch_delete_force";break;
        case "tag":cmd="tag_create";arg=name;value="refs/heads/"+branch;break;
        case "worktree":cmd="worktree_add";arg=name;value=branch;break;
        case "push":case "remote_delete":case "fetch":
          cmd=action==="push"?"branch_push":action==="fetch"?"branch_fetch":"branch_remote_delete";
          value=JSON.stringify({remote,destination,setUpstream:setTracking});break;
        case "upstream":cmd="branch_upstream";value=upstream;break;
        case "unset_upstream":cmd="branch_upstream";break;
        case "pull":cmd="branch_pull";break;
        case "rebase":case "reset":case "merge_current":case "rebase_onto_current":
          cmd="branch_"+action;value=ack?"allow-published":"";break;
        default:throw Error("Unknown branch action");
      }
      await request(repo.path,cmd,arg,value);
      await onDone();onClose();
    }catch(e){
      setError(String(e));
      // Merge and rebase can leave Git in progress even when they fail.
      if(["merge_current","rebase","rebase_onto_current","pull"].includes(action))await onRefresh().catch(()=>{});
    }finally{setBusy(false);}
  }
  const description={
    create:"Create a local branch at the selected branch tip without switching.",
    rename:"Rename this local branch.",
    delete:"Git will refuse if the branch is unmerged or checked out in a worktree.",
    force_delete:"Remove this local branch even if it is unmerged. A recovery reference is saved first.",
    tag:"Create a local tag at the selected branch tip.",
    worktree:"Choose an absolute path that does not exist. The branch must be free in other worktrees.",
    push:"Push this branch to the selected remote destination. Existing remote history is protected by Git.",
    remote_delete:"Delete the named branch from the selected remote. This affects other collaborators.",
    fetch:"Fetch the named remote branch without merging it into the working tree.",
    upstream:"Choose a fetched remote-tracking branch.",
    unset_upstream:"Remove the upstream configuration for this local branch.",
    pull:"Fetch the upstream and fast-forward the current branch. Local changes must be saved first.",
    rebase:"Rebase the current branch onto the selected branch. A clean working tree is required and a recovery reference is saved.",
    reset:"Move the current branch to the selected branch using reset --keep. A clean working tree is required and a recovery reference is saved.",
    merge_current:"Switch to this branch and merge the current branch into it. A clean working tree is required. Conflicts may need resolution here.",
    rebase_onto_current:"Switch to this branch and rebase it onto the current branch. A clean working tree is required and a recovery reference is saved."
  }[action];
  return <div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-label={titles[action]}>
    <h2>{titles[action]}</h2><p><b>{branch}</b> · {description}</p>
    <form onSubmit={submit} className="branch-action-form">
      {needsName&&<input autoFocus aria-label={action==="worktree"?"Absolute worktree path":"New name"}
        placeholder={action==="worktree"?"Absolute worktree path":"New name"} value={name} onChange={e=>setName(e.target.value)} required/>}
      {remoteAction&&<>
        <label>Remote<select value={remote} onChange={e=>setRemote(e.target.value)} required>
          {info?.remotes?.map(r=><option key={r}>{r}</option>)}</select></label>
        <label>Remote branch name<input value={destination} onChange={e=>setDestination(e.target.value)} required/></label>
        {action==="push"&&<label className="branch-check"><input type="checkbox" checked={setTracking} onChange={e=>setSetTracking(e.target.checked)}/> Set upstream</label>}
      </>}
      {action==="upstream"&&<label>Remote-tracking branch<select value={upstream} onChange={e=>setUpstream(e.target.value)} required>
        <option value="">Select a branch</option>{info?.remoteBranches?.map(r=><option key={r} value={r}>{r.replace(/^refs\/remotes\//,"")}</option>)}</select></label>}
      {["rebase","reset","rebase_onto_current"].includes(action)&&<label className="branch-check"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> Allow rewriting published commits</label>}
      {error&&<p role="alert">{error}</p>}
      <div className="branch-dialog-buttons"><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="primary" disabled={busy||(action==="upstream"&&!upstream)}>{busy?"Working…":"Confirm"}</button></div>
    </form>
  </section></div>;
}
