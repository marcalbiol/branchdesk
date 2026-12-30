import React,{useEffect,useRef,useState} from "react";
import {FileText,Search,ShieldAlert} from "lucide-react";
import {request} from "./api";
import {demoContents} from "./demo";
import {isHiddenPath,isSensitivePath} from "./projectFilePolicy";

export default function QuickFileOpen({repo,showHidden,onSelect,onClose}) {
  const [query,setQuery]=useState(""),[result,setResult]=useState(null),[error,setError]=useState(""),[index,setIndex]=useState(0);
  const input=useRef(null),list=useRef(null);
  useEffect(()=>{input.current?.focus();},[]);
  useEffect(()=>{
    let live=true;
    const term=query.trim();
    setResult(null);setError("");setIndex(0);
    if(!term)return;
    const timer=setTimeout(()=>{
      const task=repo.demo?Promise.resolve({entries:Object.keys(demoContents)
        .filter(path=>(showHidden||!isHiddenPath(path))&&path.toLowerCase().includes(term.toLowerCase()))
        .slice(0,100).map(path=>({path,name:path.split("/").at(-1),sensitive:isSensitivePath(path)})),limited:false}):
        request(repo.path,"project_file_search",term,showHidden?"show-hidden":"");
      task.then(data=>{if(live)setResult({...data,term});}).catch(e=>{if(live)setError(String(e));});
    },180);
    return()=>{live=false;clearTimeout(timer);};
  },[query,repo.path,repo.demo,showHidden]);
  const entries=result?.term===query.trim()?result.entries:[];
  useEffect(()=>{list.current?.children[index]?.scrollIntoView({block:"nearest"});},[index,result]);
  function key(e) {
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();onClose();}
    else if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();setIndex(i=>Math.max(0,Math.min(entries.length-1,i+(e.key==="ArrowDown"?1:-1))));
    }else if(e.key==="Enter"&&entries[index]){e.preventDefault();onSelect(entries[index].path);}
  }
  return <div className="palette-overlay" onMouseDown={onClose}>
    <section className="palette quick-file-open" role="dialog" aria-modal="true" aria-label="Quick open file" onMouseDown={e=>e.stopPropagation()} onKeyDown={key}>
      <div><Search size={16}/><input ref={input} aria-label="Search file name or path" role="combobox" aria-expanded={entries.length>0}
        aria-controls="quick-file-results" aria-activedescendant={entries[index]?"quick-file-option-"+index:undefined} placeholder="Search file name or path…"
        value={query} maxLength={200} onChange={e=>setQuery(e.target.value)}/><button onClick={onClose} aria-label="Close file search">Esc</button></div>
      {error&&<p role="alert">{error}</p>}
      {!query.trim()?<p>Type a file name or path in the active project.</p>:
        result?.term===query.trim()&&!entries.length?<p>No matching files.</p>:null}
      <div className="quick-file-results" id="quick-file-results" ref={list} role="listbox" aria-label="Matching files">
        {entries.map((entry,i)=><button key={entry.path} id={"quick-file-option-"+i} role="option" aria-selected={i===index}
          className={i===index?"active":""} onMouseMove={()=>setIndex(i)} onClick={()=>onSelect(entry.path)}>
          <FileText size={15}/><span>{entry.path}</span>{entry.sensitive&&<ShieldAlert size={14} aria-label="Sensitive file"/>}
        </button>)}
      </div>
      {result?.limited&&<p>Results limited. Refine the search to see more files.</p>}
    </section>
  </div>;
}
