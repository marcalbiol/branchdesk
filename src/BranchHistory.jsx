import React,{useEffect,useState} from "react";
import {request} from "./api";
import {demoLog} from "./demo";
import RevisionInspector from "./RevisionInspector";

export default function BranchHistory({repo,branch,kind="branch",renderLog,renderDiff,onBack,onAction}) {
  const [entries,setEntries]=useState([]),[selected,setSelected]=useState(0);
  const [more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    let live=true;setEntries([]);setSelected(0);setError("");setMore(false);setBusy(false);
    if(repo.demo){setEntries(branch===repo.branch?demoLog:demoLog.slice(1));return;}
    setBusy(true);
    const action=kind==="tag"?"tag_log":kind==="remote"?"remote_log":"branch_log";
    request(repo.path,action,branch,"0").then(rows=>{
      if(live){setEntries(rows);setMore(rows.length===100);}
    }).catch(e=>{if(live)setError(String(e));}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[repo.path,repo.demo,branch,kind]);
  async function loadMore() {
    setBusy(true);
    try {
      const action=kind==="tag"?"tag_log":kind==="remote"?"remote_log":"branch_log";
      const rows=await request(repo.path,action,branch,String(entries.length));
      setEntries(old=>[...old,...rows]);setMore(rows.length===100);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <section className={onBack?"full-page":"branch-history-pane"} aria-label="Reference history">
    <p className="revision-context">{kind==="tag"?"Tag":kind==="remote"?"Remote branch":"Branch"} · {branch}</p>
    {onBack&&<button className="secondary back-branches" onClick={onBack}>Back to branches</button>}
    {busy&&!entries.length&&<p role="status">Loading commits…</p>}
    {error&&<p role="alert">{error}</p>}
    {renderLog(entries,selected,setSelected)}
    {more&&<button className="secondary history-more" disabled={busy} onClick={loadMore}>Load more commits</button>}
    <RevisionInspector repo={repo} target={entries[selected]?.hash||""} renderDiff={renderDiff} onAction={onAction} commitIndex={selected} commitCount={entries.length} onCommitStep={setSelected}/>
  </section>;
}
