import React,{useEffect,useRef,useState} from "react";
import {request} from "./api.js";
import {demoContents} from "./demo.js";
import {isHiddenPath,isSensitivePath} from "./projectFilePolicy.js";
import {comparisonDiff,comparisonText} from "./localComparison.js";
import QuickFileOpen from "./QuickFileOpen.jsx";

export default function LocalComparison({repo,initial,onClose,renderDiff}) {
  const [source,setSource]=useState(initial.path||""),[target,setTarget]=useState("");
  const [kind,setKind]=useState(initial.kind||"file"),[clipboard,setClipboard]=useState("");
  const [picking,setPicking]=useState(null),[result,setResult]=useState(null);
  const [busy,setBusy]=useState(false),[reading,setReading]=useState(false),[error,setError]=useState("");
  const [mode,setMode]=useState("split");
  const live=useRef(false),sourceInput=useRef(null),targetInput=useRef(null);
  useEffect(()=>{
    live.current=true;
    return()=>{live.current=false;};
  },[]);
  function change(setter,value) {
    setter(value);
    setResult(null);
    setError("");
  }
  function changeClipboard(value) {
    if(value.length<=2*1024*1024){change(setClipboard,value);return;}
    change(setClipboard,"");
    setError("Clipboard text exceeds the 2 MiB comparison limit.");
  }
  async function file(path) {
    if(isHiddenPath(path)||isSensitivePath(path))throw Error("This path is excluded from comparison.");
    if(repo.demo){
      if(!Object.hasOwn(demoContents,path))throw Error("File not found in the example project.");
      return demoContents[path];
    }
    return request(repo.path,"project_file_preview",path,"{}");
  }
  async function readClipboard() {
    setReading(true);
    setError("");
    try {
      if(!navigator.clipboard?.readText)throw Error();
      const text=await navigator.clipboard.readText();
      if(live.current)change(setClipboard,comparisonText({modified:text},"Clipboard text"));
    }catch(error){if(live.current)setError(error.message||"Clipboard access is unavailable. Paste its text into the field.");}
    finally{if(live.current)setReading(false);}
  }
  async function compare(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    const [left,right]=[initial.selection!=null?`Selection in ${initial.path}`:source,kind==="file"?target:"Clipboard text"];
    try {
      const [original,modified]=await Promise.all([
        initial.selection!=null?{modified:initial.selection}:file(source),
        kind==="file"?file(target):{modified:clipboard}
      ]);
      if(live.current)setResult({left,right,content:comparisonDiff({label:left,data:original},{label:right,data:modified})});
    }catch(error){if(live.current)setError(String(error));}
    finally{if(live.current)setBusy(false);}
  }
  function swap() {
    setResult(({left,right,content})=>({
      left:right,right:left,content:{...content,original:content.modified,modified:content.original}
    }));
  }
  function closePicker(path) {
    if(path)change(picking==="source"?setSource:setTarget,path);
    const input=picking==="source"?sourceInput:targetInput;
    setPicking(null);
    requestAnimationFrame(()=>input.current?.focus());
  }
  return <>
    <div className="overlay" onMouseDown={onClose}>
      <section className="run-profiles local-comparison" role="dialog" aria-modal="true" aria-label="Compare local text"
        onMouseDown={event=>event.stopPropagation()} onKeyDown={event=>{
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}
        }}>
        <button className="secondary run-close" autoFocus={initial.selection!=null} onClick={onClose}>Close</button>
        <h2>Compare local text</h2>
        <form onSubmit={compare}>
          <fieldset disabled={busy||reading}>
            {initial.selection!=null?<p>Source · Selection in {initial.path}</p>:<div>
              <label>Source path<input autoFocus ref={sourceInput} value={source} onChange={event=>change(setSource,event.target.value)}/></label>
              <button type="button" className="secondary" onClick={()=>setPicking("source")}>Browse source</button>
            </div>}
            <label>Compare with <select value={kind} onChange={event=>change(setKind,event.target.value)}>
              <option value="file">File in {repo.name}</option><option value="clipboard">Clipboard text</option>
            </select></label>
            {kind==="file"?<div>
              <label>Target path<input ref={targetInput} value={target} onChange={event=>change(setTarget,event.target.value)}/></label>
              <button type="button" className="secondary" onClick={()=>setPicking("target")}>Browse target</button>
            </div>:<div>
              <label>Clipboard text<textarea autoComplete="off" spellCheck={false}
                value={clipboard} onChange={event=>changeClipboard(event.target.value)}/></label>
              <button type="button" className="secondary" onClick={readClipboard}>Read clipboard</button>
            </div>}
            <button type="submit" className="primary" disabled={initial.selection==null&&!source||kind==="file"&&!target}>Compare</button>
          </fieldset>
        </form>
        {busy&&<p role="status">Loading comparison…</p>}
        {error&&<p role="alert">{error}</p>}
        {result&&<>
          <div className="local-compare-controls">
            <button className="secondary" aria-pressed={mode==="split"} onClick={()=>setMode("split")}>Split</button>
            <button className="secondary" aria-pressed={mode==="inline"} onClick={()=>setMode("inline")}>Inline</button>
            <button className="secondary" onClick={swap}>Swap sides</button>
          </div>
          <div className="diff-labels"><span>Original <small>{result.left}</small></span><span>Modified <small>{result.right}</small></span></div>
          <div className="local-compare-view">{renderDiff(result.content,mode)}</div>
        </>}
      </section>
    </div>
    {picking&&<QuickFileOpen repo={repo} showHidden={false} onSelect={closePicker} onClose={()=>closePicker()}/>}
  </>;
}
