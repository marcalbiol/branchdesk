import React, {useMemo,useState,useEffect} from "react";
import { X, Pencil, Check, ChevronLeft, ChevronRight, ShieldAlert } from "lucide-react";
import CodeEditor from "./CodeEditor";
import {conflictParts} from "./diff";
export default function MergeEditor({file,data,onClose,onSave,busy,onNext,conflictCount=1}) {
  const parts=useMemo(()=>conflictParts(data.current||""),[data]);
  const [choices,setChoices]=useState({}),[selected,setSelected]=useState(0);
  const initial=useMemo(()=>parts.map(p=>p.type==="text"?p.text:p.ours).join(""),[parts]);
  const [result,setResult]=useState(initial),[manual,setManual]=useState(false),[showBase,setShowBase]=useState(false);
  const [side,setSide]=useState("");
  const special=["binary","modify-delete","unsupported"].includes(data.kind);
  const indices=parts.flatMap((p,i)=>p.type==="conflict"?[i]:[]);
  const remaining=indices.filter(i=>!choices[i]).length;
  const revealLine=useMemo(()=>{
    const index=indices[selected]; if(index===undefined)return 1;
    return 1+parts.slice(0,index).map((p,k)=>p.type==="text"?p.text:choices[k]==="theirs"?p.theirs:choices[k]==="both"?p.ours+p.theirs:p.ours).join("").split("\n").length-1;
  },[parts,choices,selected]);
  function choose(i,side) {
    const next={...choices,[i]:side}; setChoices(next);
    setResult(parts.map((p,k)=>p.type==="text"?p.text:
      next[k]==="both"?p.ours+p.theirs:next[k]==="theirs"?p.theirs:p.ours).join(""));
  }
  useEffect(()=>{const f=e=>{if(e.key==="Escape")onClose();}; window.addEventListener("keydown",f);return()=>window.removeEventListener("keydown",f);},[onClose]);
  return <div className="overlay" role="dialog" aria-modal="true" aria-label="Resolve merge conflict">
    <section className="merge-dialog">
      <header className="merge-header"><div className="merge-icon"><Pencil size={18}/></div>
        <div><h2>Resolve merge conflict</h2><p>{file} · {conflictCount} conflicted file(s)</p></div>
        <button className="icon-btn push-right" onClick={onClose} title="Close"><X size={18}/></button>
      </header>
      <div className="merge-tools"><span><ShieldAlert size={15}/> Merge resolution</span>
        {!special&&<>{data.kind==="add-add"&&<span>Both branches added this file</span>}
        <button className="choice" onClick={()=>setShowBase(v=>!v)}>{showBase?"Hide base":"Show base"}</button>
        <div className="merge-nav"><button className="icon-btn" disabled={!indices.length} onClick={()=>setSelected((selected+indices.length-1)%indices.length)}><ChevronLeft size={16}/></button>
        <span>{indices.length?selected+1:0} / {indices.length} conflicts</span>
        <button className="icon-btn" disabled={!indices.length} onClick={()=>setSelected((selected+1)%indices.length)}><ChevronRight size={16}/></button></div></>}
      </div>
      {special?<div className="special-conflict"><h3>{data.kind==="binary"?"Binary conflict":data.kind==="modify-delete"?"Modified or deleted file":"Unsupported file type"}</h3>
        <p>{data.kind==="unsupported"?"Resolve this symbolic link or submodule outside Branchdesk.":"Choose the version to keep, or delete the file."}</p>
        {data.kind!=="unsupported"&&["ours","theirs","delete"].map(s=><button key={s} className={side===s?"choice active":"choice"} onClick={()=>setSide(s)}>
          {s==="ours"?"Keep yours":s==="theirs"?"Keep theirs":"Delete file"}{s==="ours"&&!data.hasOurs||s==="theirs"&&!data.hasTheirs?" (deleted)":""}</button>)}
      </div>:<>
      <div className={"merge-panes "+(showBase?"with-base":"")}>
        {showBase&&<div className="merge-side"><div className="pane-label">Base <span>Common ancestor</span></div><CodeEditor value={data.base||""} readOnly/></div>}
        <div className="merge-side"><div className="pane-label">Yours <span>Current branch</span></div><CodeEditor value={data.ours||""} readOnly/></div>
        <div className="merge-side result-pane"><div className="pane-label"><Pencil size={13}/> Result <span>Editable</span></div><CodeEditor value={result} onChange={v=>{setResult(v);setManual(true);}} revealLine={revealLine}/></div>
        <div className="merge-side"><div className="pane-label">Theirs <span>Incoming changes</span></div><CodeEditor value={data.theirs||""} readOnly/></div>
      </div>
      <div className="merge-choices">
        {indices.length ? <><span>Conflict {selected+1}</span>
          {manual&&<button className="choice" onClick={()=>{setResult(initial);setChoices({});setManual(false);}}>Reset manual edits</button>}
          {["ours","theirs","both"].map(s=><button key={s} disabled={manual} className={choices[indices[selected]]===s?"choice active":"choice"} onClick={()=>choose(indices[selected],s)}>{s==="ours"?"Accept yours":s==="theirs"?"Accept theirs":"Accept both"}</button>)}
          <small>{manual?"Manual editing":remaining+" unselected"}</small></> : <span>Edit the result directly to resolve this conflict.</span>}
      </div></>}
      <footer className="merge-footer"><span>Review the result before marking it resolved.</span>
        {onNext&&conflictCount>1&&<button className="secondary" onClick={()=>{if((manual||Object.keys(choices).length||side)&&!window.confirm("Discard current resolution edits?"))return;onNext();}}>Next file</button>}
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy || (special?(data.kind==="unsupported"||!side):((!manual&&remaining>0)||/^<<<<<<< /m.test(result)))}
          onClick={()=>onSave(special?{choice:side}:result)}><Check size={16}/> Apply and mark resolved</button>
      </footer>
    </section>
  </div>;
}
