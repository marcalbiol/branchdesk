import React, {useEffect,useState} from "react";
import {FolderOpen, History, Tag, FileText, GitFork} from "lucide-react";
import {request} from "./api";
import RemoteTools from "./RemoteTools";
import RepositoryExtensions from "./RepositoryExtensions";
import "./worktrees.css";

const tabs=[["worktrees","Worktrees",FolderOpen],["remotes","Remotes",GitFork],["reflog","Reflog",History],["tags","Tags",Tag],["blame","Blame",FileText],["extensions","Submodules / LFS / Flow",GitFork]];
export default function RepositoryTools({repo,onOpen,onChanged,onAddRemote,onRemoteAction,initialTab="worktrees"}) {
  const [tab,setTab]=useState(initialTab),[entries,setEntries]=useState([]),[error,setError]=useState("");
  const [dialog,setDialog]=useState(null),[path,setPath]=useState(""),[name,setName]=useState("");
  const [branch,setBranch]=useState(""),[reference,setReference]=useState("HEAD"),[busy,setBusy]=useState(false);
  const [newBranch,setNewBranch]=useState(false),[baseCommit,setBaseCommit]=useState(""),[checkout,setCheckout]=useState(false);
  const [file,setFile]=useState(""),[blameFile,setBlameFile]=useState("");
  const [worktreeRefresh,setWorktreeRefresh]=useState(0);
  async function load(kind=tab) {
    if(repo.demo||kind==="remotes"){setEntries([]);return;}
    const action={worktrees:"worktree_list",reflog:"reflog",tags:"tag_list",blame:"blame"}[kind];
    if(kind==="blame"&&!blameFile){setEntries([]);return;}
    setEntries(await request(repo.path,action,kind==="blame"?blameFile:""));
  }
  useEffect(()=>{
    let live=true;setEntries([]);setError("");setDialog(null);
    if(repo.demo||tab==="remotes"||tab==="extensions"||tab==="blame"&&!blameFile)return;
    const action={worktrees:"worktree_list",reflog:"reflog",tags:"tag_list",blame:"blame"}[tab];
    request(repo.path,action,tab==="blame"?blameFile:"").then(r=>{if(live)setEntries(r);})
      .catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,tab,blameFile,worktreeRefresh]);
  function start(action,entry=null) {
    setNewBranch(false);setBaseCommit("");setCheckout(false);
    setName("");setPath("");setBranch(repo.branches.find(b=>b!==repo.branch)||"");
    setReference(entry?.hash||"HEAD");setError("");setDialog({action,entry});
  }
  async function submit(e) {
    e.preventDefault();if(!dialog||repo.demo)return;
    const {action,entry}=dialog;setBusy(true);setError("");
    try {
      if(action==="worktree_add"&&newBranch) {
        if(!baseCommit)throw Error("Resolve the base revision first.");
        await request(repo.path,"worktree_create_from",path,JSON.stringify({branch:name,commit:baseCommit,checkout}));
      }
      else if(action==="worktree_add")await request(repo.path,action,path,branch);
      else if(action.startsWith("worktree_"))await request(repo.path,action,entry.path);
      else if(action==="recover_branch")await request(repo.path,action,name,entry.hash);
      else if(action==="tag_create")await request(repo.path,action,name,reference);
      else if(action==="tag_delete")await request(repo.path,action,entry.name);
      await load();await onChanged();setDialog(null);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const titles={worktree_add:"Add worktree",worktree_remove:"Remove worktree",worktree_lock:"Lock worktree",
    worktree_unlock:"Unlock worktree",recover_branch:"Recover as branch",tag_create:"Create tag",tag_delete:"Delete tag"};
  return <section className="full-page">
    <div className="scope-tabs" role="tablist">{tabs.map(([id,label,Icon])=><button key={id} role="tab" aria-selected={tab===id}
      className={tab===id?"chosen":""} onClick={()=>setTab(id)}><Icon size={15}/> {label}</button>)}</div>
    {repo.demo&&<p>Open a local repository to use these tools.</p>}
    {error&&!dialog&&<div role="alert" className="empty-list">{error}</div>}
    {tab==="remotes"&&<RemoteTools repo={repo} onAdd={onAddRemote} onAction={onRemoteAction}/>}
    {tab==="extensions"&&<RepositoryExtensions repo={repo} onChanged={onChanged}/>}
    {tab==="worktrees"&&<>
      <div className="worktree-toolbar">
        <button className="primary" disabled={repo.demo||busy} onClick={()=>start("worktree_add")}>Add worktree</button>
        <button className="secondary" disabled={repo.demo||busy} onClick={()=>setWorktreeRefresh(count=>count+1)}>Refresh worktrees</button>
      </div>
      <ul className="worktree-list" aria-label="Worktrees">
        {entries.map(entry=>{
          const current=entry.current??entry.path===repo.path;
          const unavailable=entry.bare||entry.missing||entry.prunable||entry.unavailable;
          const branch=current?repo.branch:entry.branch;
          const head=current?"":entry.head;
          return <li className="branch-card worktree-card" key={entry.path}>
            <FolderOpen size={17} aria-hidden="true"/>
            <div className="worktree-info">
              <b className="worktree-path" title={entry.path}>{entry.path}</b>
              <div className="worktree-meta">
                <span>{entry.bare?"Bare":branch||"Detached HEAD"}</span>
                {!entry.bare&&!branch&&head&&<code title={head}>{head.slice(0,8)}</code>}
                {current&&<span className="stat">Current</span>}
                {current&&<span>{repo.loadingStatus?"Checking changes…":repo.changes.length?`${repo.changes.length} changed`:"Clean"}</span>}
                {entry.locked&&<span className="stat">Locked</span>}
                {entry.missing&&<span className="stat">Missing</span>}
                {entry.prunable&&<span className="stat">Prunable</span>}
                {entry.unavailable&&<span className="stat">Unavailable</span>}
                {!current&&!unavailable&&!entry.locked&&<span className="stat">Available</span>}
              </div>
            </div>
            <div className="branch-actions">
              <button className="secondary" disabled={busy||current||unavailable}
                aria-label={`Open ${entry.path}`} onClick={()=>onOpen(entry.path)}>Open</button>
              <button className="secondary" disabled={busy||entry.bare}
                onClick={()=>start(entry.locked?"worktree_unlock":"worktree_lock",entry)}>{entry.locked?"Unlock":"Lock"}</button>
              <button className="secondary" disabled={busy||entry.locked||entry.bare}
                onClick={()=>start("worktree_remove",entry)}>Remove</button>
            </div>
          </li>;
        })}
      </ul>
    </>}
    {tab==="reflog"&&entries.map((e,i)=><div className="branch-card" key={e.reference+i}><code>{e.reference}</code><b>{e.message}</b>
      <button className="secondary" onClick={()=>start("recover_branch",e)}>Recover as branch</button></div>)}
    {tab==="tags"&&<><button className="primary back-branches" disabled={repo.demo} onClick={()=>start("tag_create")}>Create tag</button>
      {entries.map(e=><div className="branch-card" key={e.name}><Tag size={16}/><b>{e.name}</b><code>{e.hash.slice(0,8)}</code>
        <button className="secondary" onClick={()=>start("tag_delete",e)}>Delete</button></div>)}</>}
    {tab==="blame"&&<><form className="branch-form" onSubmit={e=>{e.preventDefault();setBlameFile(file);}}>
      <input placeholder="Repository file path" value={file} onChange={e=>setFile(e.target.value)} required/>
      <button className="primary" disabled={repo.demo}>Show blame</button></form>
      {entries.length>0&&<div className="stash-preview">{entries.map(e=><div className="blame-line" key={e.line}>
        <code title={e.subject}>{e.hash.slice(0,7)}</code><span>{e.author}</span><code>{e.line}</code><code>{e.text}</code></div>)}</div>}</>}
    {dialog&&<div className="overlay"><section role="dialog" aria-modal="true" aria-label={titles[dialog.action]} className="confirm-dialog">
      <h2>{titles[dialog.action]}</h2><form onSubmit={submit}>
      {dialog.action==="worktree_add"?<><input aria-label="Absolute worktree path" placeholder="Absolute worktree path" value={path} onChange={e=>setPath(e.target.value)} required/>
        <label><input type="checkbox" checked={newBranch} onChange={e=>setNewBranch(e.target.checked)}/> Create a new branch from a revision</label>
        {newBranch?<><input placeholder="New branch name" value={name} onChange={e=>setName(e.target.value)} required/>
          <input placeholder="Base revision" value={reference} onChange={e=>{setReference(e.target.value);setBaseCommit("");}} required/>
          <button type="button" className="secondary" disabled={busy||!reference} onClick={async()=>{
            setBusy(true);setError("");try{const r=await request(repo.path,"worktree_resolve_base",reference);setBaseCommit(r.commit);}
            catch(e){setError(String(e));}finally{setBusy(false);}
          }}>Resolve base</button>
          {baseCommit&&<code>{baseCommit}</code>}
          <label><input type="checkbox" checked={checkout} onChange={e=>setCheckout(e.target.checked)}/> Check out files in the new worktree</label>
          {!checkout&&<p>Files will remain unpopulated until you explicitly check them out.</p>}</>:
        <label>Existing branch<select value={branch} onChange={e=>setBranch(e.target.value)} required><option value="">Select branch</option>
          {repo.branches.filter(b=>b!==repo.branch).map(b=><option key={b}>{b}</option>)}</select></label>}</>:
       dialog.action==="recover_branch"?<input aria-label="New branch name" placeholder="New branch name" value={name} onChange={e=>setName(e.target.value)} required/>:
       dialog.action==="tag_create"?<><input placeholder="Tag name" value={name} onChange={e=>setName(e.target.value)} required/>
         <input placeholder="Commit or reference" value={reference} onChange={e=>setReference(e.target.value)} required/></>:
       <p>{dialog.action==="worktree_remove"?"Remove this worktree? Git will refuse if it contains uncommitted changes.":dialog.action==="tag_delete"?"Delete this local tag?":"Confirm this worktree operation."} <b>{dialog.entry?.path||dialog.entry?.name}</b></p>}
      {error&&<p role="alert">{error}</p>}
      <div><button type="button" className="secondary" onClick={()=>setDialog(null)}>Cancel</button>
        <button className="primary" disabled={busy||(dialog.action==="worktree_add"&&newBranch&&!baseCommit)}>Confirm</button></div></form></section></div>}
  </section>;
}
