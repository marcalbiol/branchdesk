import React, {useLayoutEffect,useMemo,useRef,useState} from "react";
import {X, ListChecks} from "lucide-react";
import {patchHunks} from "./partial";
import {patchLayout,patchRange} from "./patchWindow";
import "./partial-staging.css";

export default function PartialStaging({file,patch,staged,onClose,onApply,busy}) {
  const hunks=useMemo(()=>patchHunks(patch),[patch]);
  const layout=useMemo(()=>patchLayout(hunks),[hunks]);
  const [selected,setSelected]=useState(()=>new Set());
  const [range,setRange]=useState([0,80]);
  const viewport=useRef(null), pendingFocus=useRef(null);
  const virtual=layout.rows.length>200;
  useLayoutEffect(()=>{
    const element=viewport.current;
    if(!element)return;
    function update(){
      if(!virtual)return;
      const next=patchRange(layout.rows,element.scrollTop,element.clientHeight);
      setRange(old=>old[0]===next[0]&&old[1]===next[1]?old:next);
    }
    element.scrollTop=0;
    update();
    const observer=new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll",update);
    return ()=>{observer.disconnect();element.removeEventListener("scroll",update);};
  },[layout,virtual]);
  useLayoutEffect(()=>{
    if(pendingFocus.current===null)return;
    const input=viewport.current?.querySelector(`[data-patch-row="${pendingFocus.current}"] input`);
    if(input){input.focus({preventScroll:true});pendingFocus.current=null;}
  },[range]);
  function navigate(event,row){
    if(event.key!=="Tab"||!virtual)return;
    const next=layout.focusable[row.focusPosition+(event.shiftKey?-1:1)];
    if(next===undefined||next>=range[0]&&next<range[1])return;
    event.preventDefault();
    const target=layout.rows[next], element=viewport.current;
    pendingFocus.current=next;
    element.scrollTop=target.top;
    const nextRange=patchRange(layout.rows,element.scrollTop,element.clientHeight);
    setRange(nextRange);
  }
  function toggle(ids) {
    setSelected(previous=>{
      const set=new Set(previous), remove=ids.every(id=>set.has(id));
      ids.forEach(id=>remove?set.delete(id):set.add(id));return set;
    });
  }
  const [start,end]=virtual?range:[0,layout.rows.length];
  return <div className="overlay"><section className="partial-dialog" role="dialog" aria-modal="true" aria-label="Select changed lines">
    <header className="merge-header"><div className="merge-icon"><ListChecks size={18}/></div>
      <div><h2>{staged?"Unstage":"Stage"} selected lines</h2><p>{file}</p></div>
      <button className="icon-btn push-right" title="Close selection" onClick={onClose}><X size={18}/></button></header>
    <div className="patch-scroll" ref={viewport}>{!hunks.length&&<div className="empty-list">No selectable text hunks.</div>}
      <div className="patch-window" style={{height:layout.height}}>{layout.rows.slice(start,end).map((row,offset)=>{
        const index=start+offset, style={top:row.top};
        if(row.kind==="header")return <label key={"h"+row.hunkIndex} data-patch-row={index} style={style} className="patch-window-row hunk-header">
          <input type="checkbox" checked={row.ids.length>0&&row.ids.every(id=>selected.has(id))}
            onKeyDown={e=>navigate(e,row)} onChange={()=>toggle(row.ids)}/> {row.hunk.header}</label>;
        const line=row.line;
        return <label key={"l"+line.id} data-patch-row={index} style={style}
          className={"patch-window-row patch-line "+(line.text[0]==="+"?"add":line.text[0]==="-"?"remove":"same")}>
          {line.change?<input type="checkbox" checked={selected.has(line.id)} onKeyDown={e=>navigate(e,row)} onChange={()=>toggle([line.id])}/>:<span className="patch-spacer"/>}<code>{line.text}</code>
        </label>;
      })}</div>
    </div>
    <footer className="merge-footer"><span>{selected.size} lines selected</span><button className="secondary" onClick={onClose}>Cancel</button>
      <button className="primary" disabled={!selected.size||busy} onClick={()=>onApply([...selected])}>{staged?"Unstage":"Stage"} selected</button></footer>
  </section></div>;
}
