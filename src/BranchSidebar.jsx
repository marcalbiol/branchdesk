import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {GitBranch,Tag,Search,Plus,ChevronDown,ChevronRight,Cloud,Check,House,Folder,FolderOpen,FolderTree,History,PanelLeftClose} from "lucide-react";
import {request} from "./api";
import {readStored,writeStored} from "./workspace";
import {referenceTree} from "./referenceTree";
import {recentBranches} from "./recentBranches";

const groups=[
  {id:"branch",label:"Local branches",tab:"Local",Icon:GitBranch},
  {id:"remote",label:"Remote branches",tab:"Remote",Icon:Cloud},
  {id:"tag",label:"Tags",tab:"Tags",Icon:Tag}
];
const REFERENCE_PAGE_SIZE=200;
function primaryRank(name,kind) {
  const short=kind==="branch"?name:kind==="remote"?name.replace(/^[^/]+\//,""):"";
  return short==="main"?0:short==="master"?1:2;
}

function ReferenceTree({tree,kind,closed,onDirectory,renderItem,root=false}) {
  const primary=root?tree.entries.filter(e=>primaryRank(e.name,kind)<2):[];
  const others=root?tree.entries.filter(e=>primaryRank(e.name,kind)>=2):tree.entries;
  return <>
    {primary.map(renderItem)}
    {tree.directories.map(dir=>{
      const key=kind+":"+dir.path,open=!closed[key];
      return <div key={key} className="reference-directory">
        <button className="directory-toggle" aria-expanded={open} aria-label={(open?"Collapse":"Expand")+" directory "+dir.path}
          onClick={()=>onDirectory(key)}>
          {open?<ChevronDown size={12}/>:<ChevronRight size={12}/>}
          {open?<FolderOpen size={15}/>:<Folder size={15}/>} <span>{dir.name}</span>
        </button>
        {open&&<div className="directory-children"><ReferenceTree tree={dir.tree} kind={kind}
          closed={closed} onDirectory={onDirectory} renderItem={renderItem}/></div>}
      </div>;
    })}
    {others.map(renderItem)}
  </>;
}

export default function BranchSidebar({repo,selection,onSelect,onMenu,onKeys,onCreate,onCollapse}) {
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all");
  const [collapsed,setCollapsed]=useState(()=>repo.demo?{}:{remote:true,tag:true});
  const [directories,setDirectories]=useState(()=>readStored("branchdesk.groupBranches",true));
  const [closedDirectories,setClosedDirectories]=useState({});
  const [limits,setLimits]=useState({});
  useEffect(()=>{setLimits({});},[query,filter,repo.path,repo.demo]);
  const [showRecent,setShowRecent]=useState(()=>readStored("branchdesk.showRecent",true));
  const [recent,setRecent]=useState({key:"",names:[]});
  const recentKey=repo.demo?"demo:":"repo:"+repo.path;
  const needTags=filter==="tag"||(filter==="all"&&(!collapsed.tag||!!query.trim()));
  const needRemotes=filter==="remote"||(filter==="all"&&(!collapsed.remote||!!query.trim()));
  useEffect(()=>{
    const stored=readStored("branchdesk.recentBranches",{});
    const names=recentBranches(stored[recentKey]||[],repo.branch,repo.branches);
    writeStored("branchdesk.recentBranches",{...stored,[recentKey]:names});
    setRecent({key:recentKey,names});
  },[recentKey,repo.branch,repo.branches]);
  function toggleRecent(){
    setShowRecent(old=>{writeStored("branchdesk.showRecent",!old);return !old;});
  }
  const listRef=useRef(null);
  useLayoutEffect(()=>{if(listRef.current)listRef.current.scrollTop=0;},[query,filter,directories]);
  function toggleDirectories(){
    setDirectories(old=>{writeStored("branchdesk.groupBranches",!old);return !old;});
  }
  const [tags,setTags]=useState([]),[remotes,setRemotes]=useState([]),[errors,setErrors]=useState({});
  useEffect(()=>{
    let live=true;
    setTags([]);setRemotes([]);setErrors({});
    if(repo.demo){setTags(["v1.0.0","v0.9.0"]);setRemotes(["origin/main","origin/develop"]);return;}
    const load=(action,apply)=>request(repo.path,action).then(rows=>{
      if(live)apply(Array.isArray(rows)?rows:[]);
    }).catch(e=>{if(live)setErrors(old=>({...old,[action]:String(e)}));});
    if(needTags)load("tag_list",rows=>setTags(rows.map(t=>t.name)));
    if(needRemotes)load("remote_list",setRemotes);
    return()=>{live=false;};
  },[repo.path,repo.demo,repo.historyKey,needTags,needRemotes]);
  const values=useMemo(()=>({branch:repo.branches,remote:remotes,tag:tags}),[repo.branches,remotes,tags]);
  const matches=name=>name.toLowerCase().includes(query.trim().toLowerCase());
  function renderReference(id,Icon,{name,label=name},isRecent=false) {
    const current=id==="branch"&&name===repo.branch;
    return <button key={name} aria-label={isRecent?"Recent branch "+name:name}
      aria-description={current?"Checked out":undefined}
      className={"branch-item "+(selection?.kind===id&&selection.name===name?"selected-reference ":"")+(current?"active-branch":"")}
      aria-current={selection?.kind===id&&selection.name===name?"true":undefined}
      title={current?name+" (checked out)":name}
      aria-haspopup="menu" onContextMenu={e=>onMenu(e,name,false,id)} onKeyDown={e=>onKeys(e,name,id)}
      onClick={()=>onSelect(name,id)}>{primaryRank(name,id)<2?<House size={15} className={"primary-branch-icon"+(current?" current-branch-icon":"")}/>:<Icon size={15} className={current?"current-branch-icon":undefined}/>}<span>{label}</span>
      {current&&<span className="current-branch-badge"><Check size={11}/> Current</span>}
    </button>;
  }
  const recentNames=recent.key===recentKey?recent.names.filter(matches):[];
  return <section className="branch-browser" aria-label="Branches and tags">
    <div className="section-label">REFERENCES <span className="reference-tools">
      <button className="icon-btn" title="Show recent branches" aria-label="Show recent branches" aria-pressed={showRecent} onClick={toggleRecent}><History size={15}/></button>
      <button className="icon-btn" title="Group by directory" aria-label="Group by directory" aria-pressed={directories} onClick={toggleDirectories}><FolderTree size={15}/></button>
      <button className="icon-btn" title="Create branch" aria-label="Create branch from sidebar" onClick={onCreate}><Plus size={15}/></button>
      <button className="icon-btn" title="Collapse sidebar" aria-label="Collapse sidebar" onClick={onCollapse}><PanelLeftClose size={15}/></button>
    </span></div>
    <label className="branch-search"><Search size={15}/><input aria-label="Search branches or tags" placeholder="Search branches or tags" value={query} onChange={e=>{
      setQuery(e.target.value);setCollapsed({});setClosedDirectories({});
    }}/></label>
    <div className="branch-filters" aria-label="Filter references">
      <button aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>All</button>
      {groups.map(g=><button key={g.id} aria-pressed={filter===g.id} onClick={()=>{setFilter(g.id);setCollapsed(old=>({...old,[g.id]:false}));}}>{g.tab}</button>)}
    </div>
    <div className="branch-browser-list" ref={listRef}>
      {showRecent&&(filter==="all"||filter==="branch")&&recentNames.length>0&&<div className="reference-tree-group">
        <button className="reference-group" aria-expanded={!collapsed.recent} onClick={()=>setCollapsed(old=>({...old,recent:!old.recent}))}>
          {collapsed.recent?<ChevronRight size={13}/>:<ChevronDown size={13}/>}<History size={13}/> Recent branches <span>{recentNames.length}</span>
        </button>
        {!collapsed.recent&&<div className="reference-tree-items">{recentNames.map(name=>renderReference("branch",GitBranch,{name},true))}</div>}
      </div>}
      {groups.filter(g=>filter==="all"||filter===g.id).map(({id,label,Icon})=>{
        const items=values[id].filter(matches).sort((a,b)=>primaryRank(a,id)-primaryRank(b,id)),open=!collapsed[id];
        const limit=limits[id]||REFERENCE_PAGE_SIZE,visible=items.slice(0,limit);
        const error=errors[id==="tag"?"tag_list":id==="remote"?"remote_list":""];
        const renderItem=entry=>renderReference(id,Icon,entry);
        return <div key={id} className="reference-tree-group">
          <button className="reference-group" aria-expanded={open} onClick={()=>setCollapsed(old=>({...old,[id]:!old[id]}))}>
            {open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<Icon size={13}/> {label} <span>{items.length}</span>
          </button>
          {open&&<div className="reference-tree-items">
            {directories&&id!=="tag"?<ReferenceTree root tree={referenceTree(visible)} kind={id} closed={closedDirectories}
              onDirectory={key=>setClosedDirectories(old=>({...old,[key]:!old[key]}))} renderItem={renderItem}/>:
              visible.map(name=>renderItem({name}))}
            {items.length>limit&&<button className="list-more" onClick={()=>setLimits(old=>({...old,[id]:limit+REFERENCE_PAGE_SIZE}))}>
              Show more {label.toLowerCase()} ({items.length-limit} remaining)
            </button>}
            {error&&<p role="alert" className="branch-empty">{error}</p>}
          </div>}
        </div>;
      })}
      {query.trim()&&!groups.some(g=>(filter==="all"||filter===g.id)&&values[g.id].some(matches))&&
        <p className="branch-empty">No matching references</p>}
    </div>
  </section>;
}
