import React,{useEffect,useState} from "react";
import {request} from "./api";
import {demoLog} from "./demo";
import RevisionInspector from "./RevisionInspector";

export default function BranchHistory({repo,branch,renderLog,renderDiff,onBack,onAction}) {
  const [entries,setEntries]=useState([]),[selected,setSelected]=useState(0);
  const [more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    let live=true;setEntries([]);setSelected(0);setError("");setMore(false);
    if(repo.demo){setEntries(demoLog);return;}
    setBusy(true);
    request(repo.path,"branch_log",branch,"0").then(rows=>{
      if(live){setEntries(rows);setMore(rows.length===100);}
    }).catch(e=>{if(live)setError(String(e));}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[repo.path,repo.demo,branch]);
  async function loadMore() {
    setBusy(true);
    try {
      const rows=await request(repo.path,"branch_log",branch,String(entries.length));
      setEntries(old=>[...old,...rows]);setMore(rows.length===100);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <section className="full-page">
    <p className="revision-context">{branch}</p>
    <button className="secondary back-branches" onClick={onBack}>Back to branches</button>
    {error&&<p role="alert">{error}</p>}
    {renderLog(entries,selected,setSelected)}
    {more&&<button className="secondary history-more" disabled={busy} onClick={loadMore}>Load more commits</button>}
    <RevisionInspector repo={repo} target={entries[selected]?.hash||""} renderDiff={renderDiff} onAction={onAction}/>
  </section>;
}
