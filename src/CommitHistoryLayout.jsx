import React,{useEffect,useMemo,useRef,useState} from "react";
import {CalendarDays,Search,UserRound,X} from "lucide-react";
import RevisionInspector from "./RevisionInspector";
import {ResizeHandle} from "./LayoutControls.jsx";
import {readStored,writeStored} from "./workspace";
import "./branch-history.css";

export default function CommitHistoryLayout({repo,title,entries,selected,onSelect,renderLog,renderDiff,
  onAction,onShowAll,onBack,more,busy,error,onLoadMore}) {
  const [inspectorWidth,setInspectorWidth]=useState(()=>readStored("branchdesk.commitInspectorWidth",300));
  const [query,setQuery]=useState("");
  const [author,setAuthor]=useState("");
  const [age,setAge]=useState("all");
  const [context,setContext]=useState(null);
  const search=useRef(null);
  const term=query.trim().toLowerCase();
  const authors=useMemo(()=>[...new Set(entries.map(commit=>commit.author).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),[entries]);
  const matches=useMemo(()=>{
    const days=age==="7d"?7:age==="30d"?30:age==="1y"?365:Infinity;
    const cutoff=Date.now()-days*86400000;
    return entries.map((commit,index)=>({commit,index})).filter(({commit})=>{
      const textMatches=!term||[commit.subject,commit.hash,commit.author].some(value=>value?.toLowerCase().includes(term));
      const authorMatches=!author||commit.author===author;
      const timestamp=Date.parse(commit.date||"");
      const ageMatches=days===Infinity||(!Number.isNaN(timestamp)&&timestamp>=cutoff);
      return textMatches&&authorMatches&&ageMatches;
    });
  },[entries,term,author,age]);
  const visibleEntries=useMemo(()=>matches.map(({commit})=>commit),[matches]);
  const selectedMatch=matches.findIndex(({index})=>index===selected);
  const visibleIndex=selectedMatch<0&&matches.length?0:selectedMatch;
  const selectVisible=index=>onSelect(matches[index].index);
  const commit=visibleEntries[visibleIndex];

  useEffect(()=>{
    function focusSearch(event) {
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==="l"&&
        search.current?.getClientRects().length&&
        !document.querySelector("dialog[open],.overlay,.palette-overlay")){
        event.preventDefault();
        search.current?.select();
      }
    }
    window.addEventListener("keydown",focusSearch);
    return()=>window.removeEventListener("keydown",focusSearch);
  },[]);

  return <section className="branch-history-pane" aria-label="Reference history">
    <div className="branch-commits">
      <header className="branch-history-header">
        <h2 title={title}>{title}</h2>
        {onBack&&<button className="secondary" onClick={onBack}>Back to branches</button>}
        {onShowAll&&<button className="secondary" onClick={onShowAll}>All branches</button>}
        {more&&<button className="secondary" disabled={busy} onClick={onLoadMore}>Load more commits</button>}
        <div className="history-filter-bar" role="group" aria-label="Filter commit history">
          <label className="history-filter-search"><Search size={15}/><input ref={search} type="search" aria-label="Search loaded commits" placeholder="Text or hash"
            value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<button type="button" title="Clear commit search" aria-label="Clear commit search" onClick={()=>setQuery("")}><X size={14}/></button>}</label>
          <label className="history-filter-select"><UserRound size={14}/><select aria-label="Filter commits by author" value={author} onChange={event=>setAuthor(event.target.value)}>
            <option value="">All authors</option>{authors.map(name=><option key={name} value={name}>{name}</option>)}
          </select></label>
          <label className="history-filter-select"><CalendarDays size={14}/><select aria-label="Filter commits by date" value={age} onChange={event=>setAge(event.target.value)}>
            <option value="all">Any date</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="1y">Last year</option>
          </select></label>
          {(author||age!=="all")&&<button className="history-filter-clear" type="button" onClick={()=>{setAuthor("");setAge("all");}}>Clear filters</button>}
        </div>
      </header>
      {busy&&!entries.length?<p className="empty-list" role="status">Loading commits…</p>:
        (term||author||age!=="all")&&!matches.length?<p className="empty-list" role="status">No matching commits in the loaded history.</p>:
        renderLog(visibleEntries,visibleIndex,selectVisible,(event,index)=>{
          event.preventDefault();
          onSelect(matches[index]?.index??index);
          setContext({x:Math.min(event.clientX,window.innerWidth-220),y:Math.min(event.clientY,window.innerHeight-145),commit:visibleEntries[index]});
        })}
      {error&&<p className="empty-list" role="alert">{error}</p>}
      {context&&<>
        <button className="history-context-dismiss" aria-label="Close commit actions" onClick={()=>setContext(null)} />
        <div className="history-context-menu" role="menu" aria-label={`Actions for ${context.commit.subject}`} style={{left:context.x,top:context.y}}>
          <button role="menuitem" onClick={async()=>{try{await navigator.clipboard.writeText(context.commit.hash);}catch{}setContext(null);}}>Copy Revision Number</button>
          <div className="history-context-separator" />
          <button role="menuitem" onClick={()=>{onAction?.("cherry_pick",context.commit.hash);setContext(null);}}>Cherry-pick</button>
          <button role="menuitem" onClick={()=>{onAction?.("revert",context.commit.hash);setContext(null);}}>Revert Commit</button>
        </div>
      </>}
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
