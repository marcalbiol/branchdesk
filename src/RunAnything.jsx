import React,{useEffect,useId,useRef,useState} from "react";
import {Play,Search} from "lucide-react";
import {matchingRuns} from "./runCatalog.js";

export default function RunAnything({repo,load,onRun,onClose}) {
  const [query,setQuery]=useState(""),[index,setIndex]=useState(0);
  const [result,setResult]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const id=useId(),list=useRef(null);
  useEffect(()=>{
    const controller=new AbortController();
    load(controller.signal).then(data=>{if(!controller.signal.aborted)setResult(data);},
      error=>{if(!controller.signal.aborted)setError(String(error));});
    return()=>controller.abort();
  },[]);
  const entries=matchingRuns(result?.entries||[],query);
  useEffect(()=>{list.current?.children[index]?.scrollIntoView({block:"nearest"});},[index,result]);
  async function run(entry) {
    if(busy||!entry)return;
    setBusy(true);
    setError("");
    try {await onRun(entry);onClose(false);}
    catch(error){setError(String(error));setBusy(false);}
  }
  function key(event) {
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();return;}
    if(event.key==="Enter"&&event.target.tagName==="INPUT"){event.preventDefault();run(entries[index]);return;}
    if(!["ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();
    setIndex(value=>Math.max(0,Math.min(entries.length-1,value+(event.key==="ArrowDown"?1:-1))));
  }
  return <div className="palette-overlay" onMouseDown={()=>onClose()}>
    <section className="palette quick-file-open" role="dialog" aria-modal="true" aria-label="Run Anything"
      onMouseDown={event=>event.stopPropagation()} onKeyDown={key}>
      <div><Search size={16}/><input autoFocus aria-label="Find a script or run configuration" role="combobox"
        aria-expanded={entries.length>0} aria-controls={id} aria-activedescendant={entries[index]?`${id}-${index}`:undefined}
        placeholder="Find a script or configuration…" value={query} maxLength={200}
        onChange={event=>{setQuery(event.target.value);setIndex(0);}}/>
        <button aria-label="Close Run Anything" onClick={()=>onClose()}>Esc</button></div>
      <p title={repo.path}>{repo.name} · {repo.path}</p>
      {error&&<p role="alert">{error}</p>}
      {!result&&!error&&<p role="status">Loading scripts…</p>}
      {result&&!entries.length&&<p>No matching scripts or configurations.</p>}
      {result?.unavailable>0&&<p>{result.unavailable} registered packages unavailable.</p>}
      <div className="quick-file-results" ref={list} id={id} role="listbox" aria-label="Run suggestions">
        {entries.map((entry,i)=><button key={entry.id} id={`${id}-${i}`} role="option" aria-selected={i===index}
          className={i===index?"active":""} disabled={busy} onMouseMove={()=>setIndex(i)} onClick={()=>run(entry)}>
          <Play size={14}/><span>{entry.label} · {entry.detail}</span>
        </button>)}
      </div>
    </section>
  </div>;
}
