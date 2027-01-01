import React,{useEffect,useRef,useState} from "react";
import {cancelReads,request} from "./api.js";
import {Search} from "lucide-react";

export default function FindInFiles({repo,onSelect,onClose}) {
  const [query,setQuery]=useState(""),[filter,setFilter]=useState(""),[regex,setRegex]=useState(false);
  const [result,setResult]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[active,setActive]=useState(0);
  const requestId=useRef(0),list=useRef(null);
  const entries=result?.entries||[];
  function cancel() {
    requestId.current++;
    cancelReads(["find_in_files"]);
    setBusy(false);
  }
  useEffect(()=>()=>{requestId.current++;cancelReads(["find_in_files"]);},[]);
  useEffect(()=>{list.current?.children[active]?.scrollIntoView({block:"nearest"});},[active]);
  function update(setter,value) {
    cancel();
    setResult(null);
    setError("");
    setter(value);
  }
  async function search(event) {
    event.preventDefault();
    if(!query||busy)return;
    const id=++requestId.current;
    setBusy(true);
    setError("");
    setResult(null);
    setActive(0);
    try {
      const data=await request(repo.path,"find_in_files",query,JSON.stringify({filter,regex}));
      if(requestId.current===id)setResult(data);
    }catch(error){if(requestId.current===id)setError(String(error));}
    finally{if(requestId.current===id)setBusy(false);}
  }
  function key(event) {
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();return;}
    if(event.key==="Enter"&&event.target.name==="search-text"&&entries[active]){
      event.preventDefault();onSelect(entries[active]);return;
    }
    if(!entries.length||!["ArrowDown","ArrowUp"].includes(event.key))return;
    event.preventDefault();
    setActive(index=>Math.max(0,Math.min(entries.length-1,index+(event.key==="ArrowDown"?1:-1))));
  }
  return <div className="palette-overlay" onMouseDown={onClose}>
    <section className="palette quick-file-open find-in-files" role="dialog" aria-modal="true" aria-label="Find in Files"
      onMouseDown={event=>event.stopPropagation()} onKeyDown={key}>
      <form onSubmit={search}>
        <label><Search size={16}/> <input autoFocus aria-label="Search text" name="search-text" placeholder="Search text…"
          value={query} maxLength={250} onChange={event=>update(setQuery,event.target.value)}/></label>
        <input aria-label="Filter by path or extension" placeholder="Path or extension" maxLength={64}
          value={filter} onChange={event=>update(setFilter,event.target.value)}/>
        <label><input type="checkbox" checked={regex} onChange={event=>update(setRegex,event.target.checked)}/> Regex</label>
        <button className="primary" disabled={!query||busy}>Find</button>
        {busy?<button type="button" className="secondary" onClick={cancel}>Cancel search</button>:
          <button type="button" className="secondary" onClick={onClose}>Close</button>}
      </form>
      {busy&&<p role="status">Searching {repo.name}…</p>}
      {error&&<p role="alert">{error}</p>}
      {result&&!entries.length&&<p>No matches in {repo.name}.</p>}
      <div className="quick-file-results find-in-files-results" ref={list} role="listbox" aria-label="Text matches">
        {entries.map((entry,i)=><button key={`${entry.path}:${entry.line}`} role="option" aria-selected={i===active}
          className={i===active?"active":""} onMouseMove={()=>setActive(i)} onClick={()=>onSelect(entry)}>
          <b>{entry.path}:{entry.line}</b><span>{entry.snippet}</span>
        </button>)}
      </div>
      {result?.limited&&<p>Search limit reached. Refine the text or path to see more matches.</p>}
    </section>
  </div>;
}
