import React,{useEffect,useRef,useState} from "react";
import {FileText,GitCommitHorizontal,GitCompareArrows,Search} from "lucide-react";
import {locationKey} from "./recentLocations.js";

const icons={file:FileText,diff:GitCompareArrows,revision:GitCommitHorizontal};

export default function RecentLocations({entries,onSelect,onClose}) {
  const [query,setQuery]=useState(""),[index,setIndex]=useState(0);
  const list=useRef(null);
  const visible=entries.filter(item=>[item.path,item.revision,item.kind,item.branch].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{list.current?.children[index]?.scrollIntoView({block:"nearest"});},[index,query]);
  function key(event) {
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();return;}
    if(event.key==="Enter"&&event.target.tagName==="INPUT"&&visible[index]){
      event.preventDefault();onSelect(visible[index]);return;
    }
    if(!["ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();
    setIndex(value=>Math.max(0,Math.min(visible.length-1,value+(event.key==="ArrowDown"?1:-1))));
  }
  return <div className="palette-overlay" onMouseDown={onClose}>
    <section className="palette quick-file-open" role="dialog" aria-modal="true" aria-label="Recent locations"
      onMouseDown={event=>event.stopPropagation()} onKeyDown={key}>
      <div><Search size={16}/><input autoFocus aria-label="Find a recent location" placeholder="Find a recent location…"
        value={query} onChange={event=>{setQuery(event.target.value);setIndex(0);}}/>
        <button aria-label="Close recent locations" onClick={onClose}>Esc</button></div>
      {!visible.length&&<p>No recent locations match.</p>}
      <div className="quick-file-results" ref={list} role="listbox" aria-label="Visited locations">
        {visible.map((item,i)=>{
          const Icon=icons[item.kind];
          return <button key={locationKey(item)} role="option" aria-selected={i===index}
            className={i===index?"active":""} onMouseMove={()=>setIndex(i)} onClick={()=>onSelect(item)}>
            <Icon size={15}/><span>{item.path}{item.line?`:${item.line}`:""}</span>
            <small>{item.kind}{item.revision?` · ${item.revision.slice(0,8)}`:item.branch?` · ${item.branch}`:""}</small>
          </button>;
        })}
      </div>
    </section>
  </div>;
}
