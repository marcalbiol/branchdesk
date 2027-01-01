import React,{useEffect,useMemo,useRef,useState} from "react";
import {CalendarDays,Search,UserRound,X,GitBranch,Folder} from "lucide-react";
import RevisionInspector from "./RevisionInspector";
import {ResizeHandle} from "./LayoutControls.jsx";
import {readStored,writeStored} from "./workspace";
import {request} from "./api";
import SavedHistoryFilters from "./HistoryFilterPresets.jsx";
import CommitContextMenu from "./CommitContextMenu";
import CommitRevisionView from "./CommitRevisionView";
import CommitCompareDialog from "./CommitCompareDialog";
import "./branch-history.css";

export default function CommitHistoryLayout({repo,entries,selected,onSelect,renderLog,renderDiff,
  onAction,more,busy,onLoadMore,reference,selectedReference,onReferenceChange,referenceCommit,onReferenceCommitSelect}) {
  const [inspectorWidth,setInspectorWidth]=useState(()=>readStored("branchdesk.commitInspectorWidth",300));
  const [query,setQuery]=useState(""),[author,setAuthor]=useState(""),[age,setAge]=useState("all");
  const [path,setPath]=useState("");
  const [firstParent,setFirstParent]=useState(()=>readStored("branchdesk.firstParent:"+repo.path,false));
  const restoreHash=useRef(null);
  const [context,setContext]=useState(null),[results,setResults]=useState(null);
  const [resultKey,setResultKey]=useState(""),[searchError,setSearchError]=useState(""),[searchBusy,setSearchBusy]=useState(false);
  const [resultSelected,setResultSelected]=useState(0),[resultMore,setResultMore]=useState(false);
  const [detached,setDetached]=useState(null),[inspection,setInspection]=useState(null);
  const [secondary,setSecondary]=useState(null),[comparison,setComparison]=useState(null);
  const generation=useRef(0),search=useRef(null);
  const filters={text:query.trim(),author:author.trim(),age,reference:reference||(firstParent?"HEAD":""),path:path.trim(),firstParent};
  const filtered=!!(filters.text||filters.author||age!=="all"||reference||filters.path||firstParent);
  const key=JSON.stringify([repo.path,repo.historyKey,filters]);
  const remote=filtered&&!repo.demo;
  const title=selectedReference?`${{branch:"Branch",remote:"Remote branch",tag:"Tag"}[selectedReference.kind]} · ${selectedReference.name}`:
    reference==="HEAD"?"HEAD":"All branches";
  const references=useMemo(()=>[...new Set([
    ...(repo.branches||[]).map(name=>"refs/heads/"+name),...(reference&&reference!=="HEAD"?[reference]:[])
  ])].sort(),[repo.branches,reference]);
  const authors=useMemo(()=>[...new Set(entries.map(c=>c.author).filter(Boolean))].sort(),[entries]);

  useEffect(()=>{
    const id=++generation.current;
    setContext(null);setDetached(null);setInspection(null);setSecondary(null);setResultSelected(0);setSearchError("");setResults(null);setResultMore(false);
    if(!remote){setSearchBusy(false);return;}
    setSearchBusy(true);
    const timer=setTimeout(()=>{
      request(repo.path,"history_search",JSON.stringify(filters),"0").then(rows=>{
        if(id===generation.current){
          const hash=restoreHash.current||referenceCommit;
          const index=rows.findIndex(row=>row.hash===hash);
          if(index>=0)setResultSelected(index);
          restoreHash.current=null;setResults(rows);setResultKey(key);setResultMore(rows.length===100);
        }
      }).catch(e=>{if(id===generation.current)setSearchError(String(e));})
        .finally(()=>{if(id===generation.current)setSearchBusy(false);});
    },200);
    return()=>{clearTimeout(timer);++generation.current;};
  },[key,remote]);

  async function loadSearchPage(){
    if(searchBusy||!resultMore||resultKey!==key)return;
    const id=generation.current;
    setSearchBusy(true);
    try{
      const rows=await request(repo.path,"history_search",JSON.stringify(filters),String(results.length));
      if(id===generation.current){setResults(old=>[...old,...rows]);setResultMore(rows.length===100);}
    }catch(e){if(id===generation.current)setSearchError(String(e));}
    finally{if(id===generation.current)setSearchBusy(false);}
  }
  const term=query.trim().toLowerCase();
  const localMatches=useMemo(()=>{
    const days=age==="7d"?7:age==="30d"?30:age==="1y"?365:Infinity;
    const cutoff=Date.now()-days*86400000;
    const start=repo.demo&&reference&&reference!=="HEAD"&&reference!=="refs/heads/"+repo.branch?1:0;
    const chain=new Set();
    if(firstParent&&repo.demo){
      let row=entries[start];
      while(row&&!chain.has(row.hash)){
        chain.add(row.hash);row=entries.find(c=>c.hash===(row.parents||"").split(" ")[0]);
      }
    }
    return entries.map((commit,index)=>({commit,index})).slice(start).filter(({commit})=>{
      const textMatches=!term||[commit.subject,commit.hash,commit.author].some(v=>v?.toLowerCase().includes(term));
      const authorMatches=!author||commit.author?.toLowerCase().includes(author.toLowerCase());
      const time=Date.parse(commit.date||"");
      const ageMatches=days===Infinity||(!Number.isNaN(time)&&time>=cutoff);
      const pathMatches=!path||!repo.demo||(commit.paths||[]).some(p=>p.startsWith(path));
      return textMatches&&authorMatches&&ageMatches&&pathMatches&&(!firstParent||!repo.demo||chain.has(commit.hash));
    });
  },[entries,term,author,age,path,repo.demo,repo.branch,reference,firstParent]);
  const matches=remote?(resultKey===key&&results?results.map((commit,index)=>({commit,index})):[]):localMatches;
  const visibleEntries=matches.map(({commit})=>commit);
  const selectedMatch=remote?resultSelected:matches.findIndex(({index})=>index===selected);
  const visibleIndex=selectedMatch<0&&matches.length?0:selectedMatch;
  const selectVisible=(index,event)=>{
    if(!matches[index])return;
    if((event?.shiftKey||event?.ctrlKey||event?.metaKey)&&index!==visibleIndex){
      setSecondary(index);return;
    }
    setSecondary(null);
    setDetached(null);
    if(remote){
      setResultSelected(index);
      if(reference)onReferenceCommitSelect(matches[index].commit.hash);
    }else onSelect(matches[index].index);
  };
  const commit=detached||visibleEntries[visibleIndex];
  const pair=secondary!==null&&visibleEntries[secondary]&&commit&&!detached?
    [commit.hash,visibleEntries[secondary].hash]:null;
  function compare(){if(pair)setComparison(pair);}
  function toggleFirstParent(){
    const hash=commit?.hash;
    const next=!firstParent;
    restoreHash.current=hash||null;
    if(!next&&!query&&!author&&age==="all"&&!reference&&!path){
      const index=entries.findIndex(row=>row.hash===hash);
      if(index>=0)onSelect(index);
      restoreHash.current=null;
    }
    setFirstParent(next);writeStored("branchdesk.firstParent:"+repo.path,next);
  }
  function navigateCommit(c){
    const index=visibleEntries.findIndex(row=>row.hash===c.hash);
    if(index>=0)selectVisible(index);else setDetached(c);
  }
  const activeFilters=[
    ...(query?[["Text",query,()=>setQuery("")]]:[]),
    ...(author?[["Author",author,()=>setAuthor("")]]:[]),
    ...(age!=="all"?[["Date",age,()=>setAge("all")]]:[]),
    ...(reference?[["Reference",reference.replace(/^refs\/(heads|remotes|tags)\//,""),()=>onReferenceChange("")]]:[]),
    ...(path?[["Path",path,()=>setPath("")]]:[])
  ];
  function clear(){setQuery("");setAuthor("");setAge("all");onReferenceChange("");setPath("");}
  function applyFilters(f){setQuery(f.text||"");setAuthor(f.author||"");setAge(f.age||"all");onReferenceChange(f.reference||"");setPath(f.path||"");}
  useEffect(()=>{
    function focusSearch(event) {
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==="l"&&
        search.current?.getClientRects().length&&!document.querySelector("dialog[open],.overlay,.palette-overlay")){
        event.preventDefault();search.current.select();
      }
    }
    window.addEventListener("keydown",focusSearch);
    return()=>window.removeEventListener("keydown",focusSearch);
  },[]);
  return <section className="branch-history-pane" aria-label="Reference history">
    <div className="branch-commits">
      <header className="branch-history-header">
        <h2 title={title}>{title}</h2>
        {reference&&<button className="secondary" onClick={()=>onReferenceChange("")}>All branches</button>}
        {pair&&<button className="secondary" onClick={compare}>Compare versions</button>}
        <button className="secondary" aria-pressed={firstParent} onClick={toggleFirstParent}>First parent</button>
        <SavedHistoryFilters key={repo.path} repo={repo} filters={filters} references={references} onApply={applyFilters}/>
        {(remote?resultMore:more)&&<button className="secondary" disabled={remote?searchBusy:busy}
          onClick={remote?loadSearchPage:onLoadMore}>Load more commits</button>}
        <div className="history-filter-bar" role="group" aria-label="Filter commit history">
          <label className="history-filter-search"><Search size={15}/><input ref={search} type="search" aria-label="Search commit history" placeholder="Text or hash"
            value={query} onChange={event=>setQuery(event.target.value)}/></label>
          <label className="history-filter-select"><GitBranch size={14}/><select aria-label="Filter commits by branch" value={reference} onChange={e=>onReferenceChange(e.target.value)}>
            <option value="">All branches</option><option value="HEAD">HEAD</option>
            {references.filter(r=>r!=="HEAD").map(r=><option key={r} value={r}>{r.replace(/^refs\/(heads|remotes|tags)\//,"")}</option>)}
          </select></label>
          <label className="history-filter-search"><UserRound size={14}/><input aria-label="Filter commits by author" placeholder="Author" list="history-authors"
            value={author} onChange={e=>setAuthor(e.target.value)}/><datalist id="history-authors">{authors.map(a=><option key={a} value={a}/>)}</datalist></label>
          <label className="history-filter-select"><CalendarDays size={14}/><select aria-label="Filter commits by date" value={age} onChange={event=>setAge(event.target.value)}>
            <option value="all">Any date</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="1y">Last year</option>
          </select></label>
          <label className="history-filter-search"><Folder size={14}/><input aria-label="Filter commits by path" placeholder="File or folder path"
            value={path} onChange={e=>setPath(e.target.value)}/></label>
        </div>
        {!!activeFilters.length&&<div className="history-active-filters">
          {activeFilters.map(([label,value,remove])=><button key={label} onClick={remove} aria-label={`Remove ${label} filter`}>{label} · {value} <X size={12}/></button>)}
          <button onClick={clear}>Clear filters</button>
        </div>}
      </header>
      {(remote?searchBusy&&!matches.length:busy&&!entries.length)?<p className="empty-list" role="status">Loading commits…</p>:
        remote&&searchError?<p className="empty-list" role="alert">{searchError}</p>:
        filtered&&!matches.length?<p className="empty-list" role="status">No matching commits.</p>:
        renderLog(visibleEntries,visibleIndex,selectVisible,(event,index)=>{
          event.preventDefault();
          if(!pair||index!==visibleIndex&&index!==secondary)selectVisible(index);
          setContext({x:Math.min(event.clientX,window.innerWidth-220),y:Math.min(event.clientY,window.innerHeight-145),commit:visibleEntries[index]});
        },secondary)}
      {detached&&<button className="secondary" onClick={()=>setDetached(null)}>Return to history</button>}
      {context&&<CommitContextMenu repo={repo} commit={context.commit} position={context}
        onClose={()=>setContext(null)} onAction={onAction} onNavigate={navigateCommit}
        onCompare={pair?compare:null}
        onInspect={(kind,hash)=>setInspection({kind,hash})}/>}
      {inspection&&<CommitRevisionView repo={repo} {...inspection} renderDiff={renderDiff} onClose={()=>setInspection(null)}/>}
      {comparison&&<CommitCompareDialog repo={repo} base={comparison[0]} target={comparison[1]} renderDiff={renderDiff} onClose={()=>setComparison(null)}/>}
    </div>
    <ResizeHandle label="Resize commit inspector" value={inspectorWidth} min={220} max={520} direction={-1}
      onChange={width=>{setInspectorWidth(width);writeStored("branchdesk.commitInspectorWidth",width);}}/>
    <div className="branch-inspector" style={{"--inspector-width":inspectorWidth+"px"}}>
      <RevisionInspector repo={repo} target={commit?.hash||""} commit={commit??null}
        renderDiff={renderDiff} onAction={onAction} commitIndex={visibleIndex}
        commitCount={matches.length} onCommitStep={selectVisible}/>
    </div>
  </section>;
}
