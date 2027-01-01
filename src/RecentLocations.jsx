import React,{useEffect,useRef,useState} from "react";
import {FileText,GitCommitHorizontal,GitCompareArrows,Search} from "lucide-react";
import {locationKey} from "./recentLocations.js";

const icons={file:FileText,diff:GitCompareArrows,revision:GitCommitHorizontal};

export default function RecentLocations({entries,onSelect,onClose,manage,error}) {
  const [query,setQuery]=useState(""),[index,setIndex]=useState(0);
  const [editing,setEditing]=useState(null),[name,setName]=useState("");
  const list=useRef(null);
  const visible=entries.filter(item=>[item.path,item.revision,item.kind,item.branch,item.label].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const title=manage?"Bookmarks":"Recent locations",keyFor=manage?.keyFor||locationKey;
  const selectedIndex=Math.min(index,visible.length-1);
  useEffect(()=>{list.current?.children[index]?.scrollIntoView({block:"nearest"});},[index,query]);
  function key(event) {
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();if(editing)setEditing(null);else onClose();return;}
    if(editing)return;
    if(event.key==="Enter"&&event.target.tagName==="INPUT"&&visible[selectedIndex]){
      event.preventDefault();onSelect(visible[selectedIndex]);return;
    }
    if(!["ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();
    setIndex(value=>Math.max(0,Math.min(visible.length-1,value+(event.key==="ArrowDown"?1:-1))));
  }
  return <div className="palette-overlay" onMouseDown={onClose}>
    <section className="palette quick-file-open" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={event=>event.stopPropagation()} onKeyDown={key}>
      <div><Search size={16}/><input autoFocus aria-label={manage?"Find a bookmark":"Find a recent location"}
        placeholder={manage?"Find a bookmark…":"Find a recent location…"}
        value={query} onChange={event=>{setQuery(event.target.value);setIndex(0);}}/>
        <button aria-label={"Close "+title.toLowerCase()} onClick={onClose}>Esc</button></div>
      {error&&<p role="alert">{error}</p>}
      {!visible.length&&<p>{manage?"No bookmarks match.":"No recent locations match."}</p>}
      {editing&&<form className="bookmark-edit" onSubmit={event=>{event.preventDefault();manage.rename(editing,name);setEditing(null);}}>
        <input autoFocus aria-label="Bookmark name" placeholder="Bookmark name" value={name} maxLength={100} onChange={event=>setName(event.target.value)}/>
        <button className="secondary">Save</button>
      </form>}
      <div className="quick-file-results" ref={list} role={manage?undefined:"listbox"} aria-label={title}>
        {visible.map((item,i)=>{
          const Icon=icons[item.kind];
          const entry=<button role={manage?undefined:"option"} aria-selected={manage?undefined:i===selectedIndex}
            className={i===selectedIndex?"active":""} onMouseMove={()=>setIndex(i)} onClick={()=>onSelect(item)}>
            <Icon size={15}/><span>{item.label?`${item.label} · `:""}{item.path}{item.line?`:${item.line}`:""}</span>
            <small>{item.kind}{item.revision?` · ${item.revision.slice(0,8)}`:item.branch?` · ${item.branch}`:""}</small>
          </button>;
          return <React.Fragment key={keyFor(item)}>{manage?<div className="bookmark-row">
            {entry}<button className="icon-btn" title="Rename bookmark" onClick={()=>{setEditing(item);setName(item.label||"");}}>Rename</button>
            <button className="icon-btn" title="Remove bookmark" onClick={()=>manage.remove(item)}>Remove</button>
          </div>:entry}</React.Fragment>;
        })}
      </div>
    </section>
  </div>;
}
