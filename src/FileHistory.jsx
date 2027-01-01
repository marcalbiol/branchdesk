import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {cancelReads,request} from "./api.js";
import {Bookmark} from "lucide-react";
import MediaReview from "./MediaReview.jsx";
import {isMediaPath} from "./mediaReview.js";

export default function FileHistory({repo,path,onClose,renderDiff,restore,onLocation,onLocationPosition,onBookmark,isBookmarked}) {
  const [page,setPage]=useState(null),[entries,setEntries]=useState([]),[error,setError]=useState("");
  const [loading,setLoading]=useState(true),[selected,setSelected]=useState(()=>restore?
    {hash:restore.revision,path:restore.path,parents:[],previousPath:restore.path}:null);
  const [comparison,setComparison]=useState("view"),[content,setContent]=useState(null),[previewError,setPreviewError]=useState("");
  const live=useRef(false);
  const preview=useRef(null),scrollTimer=useRef(null);
  const reference=selected?{kind:"revision",path:selected.path,revision:selected.hash,historyPath:path}:null;
  async function load(offset=0,anchor=null) {
    setLoading(true);
    setError("");
    try {
      const next=await request(repo.path,"file_history",path,JSON.stringify({offset,anchor}));
      if(!live.current)return;
      setPage(next);
      setEntries(items=>offset?[...items,...next.entries]:next.entries);
    }catch(error){if(live.current)setError(String(error));}
    finally{if(live.current)setLoading(false);}
  }
  useEffect(()=>{
    live.current=true;
    load();
    return()=>{live.current=false;clearTimeout(scrollTimer.current);cancelReads(["file_history","file_history_content"]);};
  },[]);
  useEffect(()=>{
    if(!selected)return;
    let active=true;
    setContent(null);
    setPreviewError("");
    let base=null;
    if(comparison.startsWith("parent:")){
      const parent=Number(comparison.slice(7));
      base={hash:selected.parents[parent],path:parent===0?selected.previousPath:selected.path};
    }else if(comparison.startsWith("commit:")){
      const other=entries.find(entry=>entry.hash===comparison.slice(7));
      if(other)base={hash:other.hash,path:other.path};
    }
    request(repo.path,"file_history_content",path,JSON.stringify({
      selected:{hash:selected.hash,path:selected.path},base,local:comparison==="local"
    })).then(data=>{
      if(!active)return;
      setContent(data);
      if(!data.selectedMissing)onLocation?.(reference);
    },error=>{if(active)setPreviewError(String(error));});
    return()=>{active=false;cancelReads(["file_history_content"]);};
  },[selected,comparison]);
  useLayoutEffect(()=>{
    if(content&&selected?.hash===restore?.revision&&comparison==="view"&&preview.current){
      preview.current.scrollTop=restore.top||0;
      preview.current.scrollLeft=restore.left||0;
    }
  },[content,selected,comparison,restore]);
  function rememberScroll(event) {
    if(!reference||!content||comparison!=="view")return;
    const position={top:event.currentTarget.scrollTop,left:event.currentTarget.scrollLeft};
    clearTimeout(scrollTimer.current);
    scrollTimer.current=setTimeout(()=>onLocationPosition?.(reference,position),150);
  }
  return <div className="overlay" onMouseDown={onClose}>
    <section className="run-profiles file-history-dialog" role="dialog" aria-modal="true" aria-label="File history"
      onMouseDown={event=>event.stopPropagation()} onKeyDown={event=>{
        if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}
      }}>
      <button autoFocus className="secondary run-close" onClick={onClose}>Close</button>
      <h2>File history</h2><p>{repo.name} · {path}</p>
      <div className="file-history-grid">
        <div className="file-history-entries">
          {entries.map(entry=><button className="secondary" key={entry.hash} aria-pressed={selected?.hash===entry.hash}
            onClick={()=>{setComparison("view");setSelected(entry);}}>
            <b>{entry.subject}</b>
            <small>{entry.hash.slice(0,8)} · {entry.author} · {new Date(entry.date).toLocaleString()}</small>
            <small>{entry.path}{entry.previousPath!==entry.path?` ← ${entry.previousPath}`:""}{entry.status==="D"?" · Deleted":""}
              {entry.parents.length>1?" · Merge":""}</small>
          </button>)}
          {error&&<p role="alert">{error}</p>}
          {loading&&<p role="status">Loading history…</p>}
          {!loading&&!error&&!entries.length&&<p>No history for this file on the current branch.</p>}
          {(page?.more||error&&entries.length>0)&&<button className="secondary" disabled={loading} onClick={()=>load(page.next,page.anchor)}>Load more</button>}
          {page?.limited&&<p>History is limited to 800 commits.</p>}
        </div>
        <div className="file-history-preview" ref={preview} onScroll={rememberScroll}>
          {selected&&<label>View <select value={comparison} onChange={event=>setComparison(event.target.value)}>
            <option value="view">Revision content</option>
            <option value="local">Compare with working tree</option>
            {selected.parents.map((hash,i)=><option key={hash} value={`parent:${i}`}>Compare with parent {i+1} ({hash.slice(0,8)})</option>)}
            {entries.filter(entry=>entry.hash!==selected.hash).map(entry=><option key={entry.hash} value={"commit:"+entry.hash}>
              Compare with {entry.hash.slice(0,8)} · {entry.subject}
            </option>)}
          </select></label>}
          {reference&&content&&!content.selectedMissing&&<button className="diff-stage" aria-label="Bookmark revision"
            aria-pressed={isBookmarked(reference)} onClick={()=>onBookmark({...reference,top:preview.current.scrollTop,left:preview.current.scrollLeft})}>
            <Bookmark size={14} fill={isBookmarked(reference)?"currentColor":"none"}/></button>}
          {previewError?<p role="alert">{previewError}</p>:content?<>
            {content.selectedMissing&&<p>File absent from this revision.</p>}
            {content.otherMissing&&<p>File absent from the comparison.</p>}
            {isMediaPath(selected.path)&&!content.selectedMissing?<MediaReview repo={repo} items={[
              {path:selected.path,revision:selected.hash,label:"Selected revision"},
              ...(comparison==="local"?[{path,label:"Working tree"}]:
                comparison.startsWith("parent:")?[{path:comparison==="parent:0"?selected.previousPath:selected.path,revision:selected.parents[Number(comparison.slice(7))],label:"Parent revision"}]:
                comparison.startsWith("commit:")?entries.filter(e=>e.hash===comparison.slice(7)).map(e=>({path:e.path,revision:e.hash,label:"Comparison revision"})):[])
            ]}/>:comparison==="view"&&!content.binary&&!content.tooLarge?
              <pre tabIndex={0}>{content.modified}</pre>:renderDiff(content)}
          </>:selected&&<p role="status">Loading revision…</p>}
        </div>
      </div>
    </section>
  </div>;
}
