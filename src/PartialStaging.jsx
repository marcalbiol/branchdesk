import React, {useMemo,useState} from "react";
import {X, ListChecks} from "lucide-react";
import {patchHunks} from "./partial";

export default function PartialStaging({file,patch,staged,onClose,onApply,busy}) {
  const hunks=useMemo(()=>patchHunks(patch),[patch]);
  const [selected,setSelected]=useState([]);
  function toggle(ids) {
    setSelected(previous=>{
      const set=new Set(previous), remove=ids.every(id=>set.has(id));
      ids.forEach(id=>remove?set.delete(id):set.add(id));return [...set];
    });
  }
  return <div className="overlay"><section className="partial-dialog" role="dialog" aria-modal="true" aria-label="Select changed lines">
    <header className="merge-header"><div className="merge-icon"><ListChecks size={18}/></div>
      <div><h2>{staged?"Unstage":"Stage"} selected lines</h2><p>{file}</p></div>
      <button className="icon-btn push-right" title="Close selection" onClick={onClose}><X size={18}/></button></header>
    <div className="patch-scroll">{!hunks.length&&<div className="empty-list">No selectable text hunks.</div>}
      {hunks.map(h=>{
        const ids=h.lines.filter(l=>l.change).map(l=>l.id);
        return <div key={h.header} className="patch-hunk">
          <label className="hunk-header"><input type="checkbox" checked={ids.length>0&&ids.every(id=>selected.includes(id))} onChange={()=>toggle(ids)}/> {h.header}</label>
          {h.lines.map(l=><label key={l.id} className={"patch-line "+(l.text[0]==="+"?"add":l.text[0]==="-"?"remove":"same")}>
            {l.change?<input type="checkbox" checked={selected.includes(l.id)} onChange={()=>toggle([l.id])}/>:<span className="patch-spacer"/>}<code>{l.text}</code>
          </label>)}
        </div>;
      })}
    </div>
    <footer className="merge-footer"><span>{selected.length} lines selected</span><button className="secondary" onClick={onClose}>Cancel</button>
      <button className="primary" disabled={!selected.length||busy} onClick={()=>onApply(selected)}>{staged?"Unstage":"Stage"} selected</button></footer>
  </section></div>;
}
