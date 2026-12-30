import React,{useEffect,useState} from "react";
import {request} from "./api";
import {demoLog} from "./demo";
import CommitHistoryLayout from "./CommitHistoryLayout";

export default function BranchHistory({repo,branch,kind="branch",renderLog,renderDiff,onBack,onAction,onShowAll}) {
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
  const kindLabel=kind==="tag"?"Tag":kind==="remote"?"Remote branch":"Branch";
  return <CommitHistoryLayout repo={repo} title={kindLabel+" · "+branch} entries={entries} selected={selected}
    initialReference={(kind==="tag"?"refs/tags/":kind==="remote"?"refs/remotes/":"refs/heads/")+branch}
    onSelect={setSelected} renderLog={renderLog} renderDiff={renderDiff} onAction={onAction}
    onBack={onBack} onShowAll={onShowAll} more={more} busy={busy} error={error} onLoadMore={loadMore}/>;
}
