import React,{useEffect,useMemo,useState} from "react";
import {GitBranch,Tag,Search,Plus,ChevronDown,ChevronRight,Cloud,Check,House} from "lucide-react";
import {request} from "./api";

const groups=[
  {id:"branch",label:"Local branches",tab:"Local",Icon:GitBranch},
  {id:"remote",label:"Remote branches",tab:"Remote",Icon:Cloud},
  {id:"tag",label:"Tags",tab:"Tags",Icon:Tag}
];
function primaryRank(name,kind) {
  const short=kind==="branch"?name:kind==="remote"?name.replace(/^[^/]+\//,""):"";
  return short==="main"?0:short==="master"?1:2;
}

export default function BranchSidebar({repo,selection,onSelect,onMenu,onKeys,onCreate}) {
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all");
  const [collapsed,setCollapsed]=useState({});
  const [tags,setTags]=useState([]),[remotes,setRemotes]=useState([]),[errors,setErrors]=useState({});
  useEffect(()=>{
    let live=true;
    setTags([]);setRemotes([]);setErrors({});
    if(repo.demo){setTags(["v1.0.0","v0.9.0"]);setRemotes(["origin/main","origin/develop"]);return;}
    const load=(action,apply)=>request(repo.path,action).then(rows=>{
      if(live)apply(Array.isArray(rows)?rows:[]);
    }).catch(e=>{if(live)setErrors(old=>({...old,[action]:String(e)}));});
    load("tag_list",rows=>setTags(rows.map(t=>t.name)));
    load("remote_list",setRemotes);
    return()=>{live=false;};
  },[repo.path,repo.demo,repo.historyKey,repo.branches]);
  const values=useMemo(()=>({branch:repo.branches,remote:remotes,tag:tags}),[repo.branches,remotes,tags]);
  const matches=name=>name.toLowerCase().includes(query.trim().toLowerCase());
  return <section className="branch-browser" aria-label="Branches and tags">
    <div className="section-label">REFERENCES <button className="icon-btn" title="Create branch" onClick={onCreate}><Plus size={15}/></button></div>
    <label className="branch-search"><Search size={15}/><input aria-label="Search branches or tags" placeholder="Search branches or tags" value={query} onChange={e=>{setQuery(e.target.value);setCollapsed({});}}/></label>
    <div className="branch-filters" aria-label="Filter references">
      <button aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>All</button>
      {groups.map(g=><button key={g.id} aria-pressed={filter===g.id} onClick={()=>setFilter(g.id)}>{g.tab}</button>)}
    </div>
    <div className="branch-browser-list">
      {groups.filter(g=>filter==="all"||filter===g.id).map(({id,label,Icon})=>{
        const items=values[id].filter(matches).sort((a,b)=>primaryRank(a,id)-primaryRank(b,id)),open=!collapsed[id];
        const error=errors[id==="tag"?"tag_list":id==="remote"?"remote_list":""];
        return <div key={id} className="reference-tree-group">
          <button className="reference-group" aria-expanded={open} onClick={()=>setCollapsed(old=>({...old,[id]:!old[id]}))}>
            {open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<Icon size={13}/> {label} <span>{items.length}</span>
          </button>
          {open&&<div className="reference-tree-items">
            {items.map(name=><button key={name} aria-label={name}
              aria-description={id==="branch"&&name===repo.branch?"Checked out":undefined}
              className={"branch-item "+(selection?.kind===id&&selection.name===name?"selected-reference ":"")+(id==="branch"&&name===repo.branch?"active-branch":"")}
              aria-current={selection?.kind===id&&selection.name===name?"true":undefined}
              title={id==="branch"&&name===repo.branch?name+" (checked out)":name}
              aria-haspopup="menu" onContextMenu={e=>onMenu(e,name,false,id)} onKeyDown={e=>onKeys(e,name,id)}
              onClick={()=>onSelect(name,id)}>{primaryRank(name,id)<2?<House size={15} className="primary-branch-icon"/>:<Icon size={15}/>}<span>{name}</span>
              {id==="branch"&&name===repo.branch&&<span className="current-branch-badge"><Check size={11}/> Current</span>}
            </button>)}
            {error&&<p role="alert" className="branch-empty">{error}</p>}
          </div>}
        </div>;
      })}
      {query.trim()&&!groups.some(g=>(filter==="all"||filter===g.id)&&values[g.id].some(matches))&&
        <p className="branch-empty">No matching references</p>}
    </div>
  </section>;
}
