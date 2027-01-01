import React,{useEffect,useMemo,useState} from "react";
import {ExternalLink,GitPullRequest,RefreshCw,Search} from "lucide-react";
import {detectPullRequestRepository,normalizePullRequests,pullRequestEndpoint} from "./pullRequestApi";
import {openBrowser} from "./externalTools";

const states=["open","closed","merged"];
const displayDate=value=>{const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleDateString();};
export default function PullRequests({repo,settings}) {
  const provider=useMemo(()=>detectPullRequestRepository(repo.remoteDetails||[]),[repo.remoteDetails]);
  const [state,setState]=useState("open"),[query,setQuery]=useState(""),[rows,setRows]=useState([]);
  const [loading,setLoading]=useState(false),[error,setError]=useState(""),[generation,setGeneration]=useState(0);
  async function browse(event,url) {
    event.preventDefault();
    try {await openBrowser(url,settings);}catch(e){setError(String(e.message||e));}
  }
  useEffect(()=>{
    let active=true;
    setRows([]);setError("");
    if(!provider||repo.demo)return;
    setLoading(true);
    fetch(pullRequestEndpoint(provider,state),{headers:{Accept:provider.host==="github"?"application/vnd.github+json":"application/json"}})
      .then(async response=>{
        if(!response.ok)throw Error(response.status===404?"Repository or pull request data is unavailable. Private repositories need an authenticated provider connection.":`Provider request failed (${response.status}).`);
        return response.json();
      }).then(payload=>{if(active)setRows(normalizePullRequests(provider,payload));})
      .catch(reason=>{if(active)setError(String(reason));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[provider?.host,provider?.workspace,provider?.repository,repo.demo,state,generation]);
  const expected=state.toUpperCase();
  const visible=rows.filter(item=>item.state===expected&&(!query||[item.title,item.author,item.source,item.target,String(item.id)].some(value=>value.toLowerCase().includes(query.toLowerCase()))));
  return <section className="pull-requests-page" aria-label="Pull requests">
    <header className="pull-requests-header"><div><h2>Pull requests</h2><p>{provider?`${provider.workspace}/${provider.repository} · ${provider.host==="bitbucket"?"Bitbucket":"GitHub"}`:"Add a GitHub or Bitbucket remote to discover pull requests."}</p></div>
      <button className="secondary" aria-label="Refresh pull requests" disabled={!provider||loading} onClick={()=>setGeneration(n=>n+1)}><RefreshCw size={15}/> Refresh</button></header>
    <div className="pull-request-controls"><label><Search size={15}/><input type="search" aria-label="Search pull requests" placeholder="Search title, author or branch" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <div className="scope-tabs" role="tablist" aria-label="Pull request state">{states.map(value=><button key={value} role="tab" aria-selected={state===value} className={state===value?"chosen":""} onClick={()=>setState(value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div></div>
    {repo.demo?<p className="empty-list">Open a repository with a GitHub or Bitbucket remote to load pull requests.</p>:!provider?<p className="empty-list">No supported hosting remote found. Pull request providers currently recognize GitHub and Bitbucket Cloud URLs.</p>:loading?<p className="empty-list" role="status">Loading pull requests…</p>:error?<div className="empty-list" role="alert">{error}</div>:!visible.length?<p className="empty-list">No {state} pull requests found.</p>:
      <div className="pull-request-list">{visible.map(item=><article className="pull-request-card" key={item.id}>
        <GitPullRequest size={18}/><div className="pull-request-main"><a href={item.url} onClick={e=>browse(e,item.url)} target="_blank" rel="noreferrer" title={item.title}>{item.title} <span>#{item.id}</span></a>
          <div className="pull-request-meta"><b>{item.author}</b><span>{item.source} → {item.target}</span><time dateTime={item.updated}>Updated {displayDate(item.updated)}</time></div></div>
        <span className={`pull-request-state ${item.state.toLowerCase()}`}>{item.state}</span><a className="icon-btn" href={item.url} onClick={e=>browse(e,item.url)} target="_blank" rel="noreferrer" aria-label={`Open pull request ${item.id}`}><ExternalLink size={15}/></a>
      </article>)}</div>}
    {provider&&!repo.demo&&<small className="pull-request-note">Public pull requests are read-only in this increment. Authenticated private-repository access and review actions are still pending.</small>}
  </section>;
}
