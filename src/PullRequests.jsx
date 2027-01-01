import React,{useEffect,useMemo,useState} from "react";
import {ExternalLink,GitPullRequest,RefreshCw,Search} from "lucide-react";
import {detectPullRequestRepository,normalizePullRequests,pullRequestEndpoint} from "./pullRequestApi";
import {openBrowser} from "./externalTools";
import {invoke} from "@tauri-apps/api/core";
import HostingConnections from "./HostingConnections";
import PullRequestReview from "./PullRequestReview";
import {readStored,writeStored} from "./workspace";

const states=["open","closed","merged"];
const displayDate=value=>{const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleDateString();};
export default function PullRequests(props) {
  return <PullRequestsView key={props.repo.path} {...props}/>;
}
function PullRequestsView({repo,settings}) {
  const detected=useMemo(()=>detectPullRequestRepository(repo.remoteDetails||[]),[repo.remoteDetails]);
  const storage='branchdesk.hostingSelection:'+repo.path;
  const [connection,setConnection]=useState(()=>readStored(storage,null));
  const provider=connection?{host:connection.provider,workspace:connection.owner,repository:connection.repo}:detected;
  function connect(value){setReview(null);setConnection(value);writeStored(storage,value);}
  const [state,setState]=useState("open"),[query,setQuery]=useState(""),[rows,setRows]=useState([]);
  const [loading,setLoading]=useState(false),[error,setError]=useState(""),[generation,setGeneration]=useState(0);
  const [review,setReview]=useState(null);
  async function browse(event,url) {
    event.preventDefault();
    try {await openBrowser(url,settings);}catch(e){setError(String(e.message||e));}
  }
  useEffect(()=>{
    let active=true;
    setRows([]);setError("");
    if(!provider||repo.demo)return;
    setLoading(true);
    const loading=connection?invoke('hosting_request',{...connection,resource:'pulls',id:null}).then(result=>result.data):
      fetch(pullRequestEndpoint(provider,state),{headers:{Accept:provider.host==="github"?"application/vnd.github+json":"application/json"}})
      .then(async response=>{
        if(!response.ok)throw Error(response.status===404?"Repository or pull request data is unavailable. Private repositories need an authenticated provider connection.":`Provider request failed (${response.status}).`);
        return response.json();
      });
    loading.then(payload=>{if(active)setRows(normalizePullRequests(provider,payload));})
      .catch(reason=>{if(active)setError(String(reason));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[provider?.host,provider?.workspace,provider?.repository,connection,repo.demo,state,generation]);
  const expected=state.toUpperCase();
  const visible=rows.filter(item=>item.state===expected&&(!query||[item.title,item.author,item.source,item.target,...(item.reviewers||[]),String(item.id)].some(value=>value.toLowerCase().includes(query.toLowerCase()))));
  return <section className="pull-requests-page" aria-label="Pull requests">
    <header className="pull-requests-header"><div><h2>Pull requests</h2><p>{provider?`${provider.workspace}/${provider.repository} · ${provider.host}`:"Add a hosting remote or connect an account."}</p></div>
      <button className="secondary" aria-label="Refresh pull requests" disabled={!provider||loading} onClick={()=>setGeneration(n=>n+1)}><RefreshCw size={15}/> Refresh</button></header>
    <div className="pull-request-controls"><label><Search size={15}/><input type="search" aria-label="Search pull requests" placeholder="Search title, author, reviewer or branch" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <div className="scope-tabs" role="tablist" aria-label="Pull request state">{states.map(value=><button key={value} role="tab" aria-selected={state===value} className={state===value?"chosen":""} onClick={()=>setState(value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div></div>
    {!repo.demo&&<HostingConnections {...{repo,connection,detected}} onConnection={connect}/>}
    {repo.demo?<p className="empty-list">Open a repository to load pull requests.</p>:!provider?<p className="empty-list">Connect an account to load pull requests.</p>:loading?<p className="empty-list" role="status">Loading pull requests…</p>:error?<div className="empty-list" role="alert">{error}</div>:!visible.length?<p className="empty-list">No {state} pull requests found.</p>:
      <div className="pull-request-list">{visible.map(item=><article className="pull-request-card" key={item.id}>
        <GitPullRequest size={18}/><div className="pull-request-main"><a href={item.url} onClick={e=>browse(e,item.url)} target="_blank" rel="noreferrer" title={item.title}>{item.title} <span>#{item.id}</span></a>
          <div className="pull-request-meta"><b>{item.author}</b><span>{item.source} → {item.target}</span>
            {!!item.reviewers?.length&&<span>Reviewers · {item.reviewers.join(", ")}</span>}
            <time dateTime={item.updated}>Updated {displayDate(item.updated)}</time></div></div>
        {connection&&<button className="secondary" onClick={()=>setReview(item.id)}>Review</button>}
        <span className={`pull-request-state ${item.state.toLowerCase()}`}>{item.state}</span><a className="icon-btn" href={item.url} onClick={e=>browse(e,item.url)} target="_blank" rel="noreferrer" aria-label={`Open pull request ${item.id}`}><ExternalLink size={15}/></a>
      </article>)}</div>}
    {connection&&review&&<PullRequestReview key={review} connection={connection} id={review} onClose={()=>setReview(null)}
      onChanged={()=>setGeneration(n=>n+1)}/>}
  </section>;
}
