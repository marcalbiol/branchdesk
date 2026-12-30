import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {save} from "@tauri-apps/plugin-dialog";
import {request,isDesktop} from "./api";

export default function CommitContextMenu({repo,commit,position,onClose,onAction,onNavigate,onInspect,onCompare}) {
  const menu=useRef(null);
  const [coords,setCoords]=useState(position),[dialog,setDialog]=useState(""),[choices,setChoices]=useState([]);
  const [name,setName]=useState(""),[mode,setMode]=useState("keep"),[allow,setAllow]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useLayoutEffect(()=>{
    const r=menu.current?.getBoundingClientRect();
    if(r)setCoords({x:Math.max(8,Math.min(position.x,window.innerWidth-r.width-8)),
      y:Math.max(8,Math.min(position.y,window.innerHeight-r.height-8))});
  },[position]);
  useEffect(()=>{
    const key=e=>{if(e.key==="Escape"&&!dialog)onClose();};
    window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[dialog,onClose]);
  const openDialog=kind=>{setError("");setName("");setMode("keep");setAllow(false);setDialog(kind);};
  async function navigate(direction) {
    try {
      setError("");
      const rows=direction==="parent"?(await Promise.all((commit.parents||"").split(" ").filter(Boolean)
        .map(hash=>repo.demo?Promise.resolve({hash,subject:hash}):request(repo.path,"commit_info",hash)))):
        repo.demo?[]:await request(repo.path,"commit_children",commit.hash);
      if(rows.length===1){onNavigate(rows[0]);onClose();return;}
      setChoices(rows);setDialog(direction);
    }catch(e){setError(String(e));setDialog(direction);setChoices([]);}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(commit.hash);onClose();}catch(e){setError(String(e));setDialog("error");}
  }
  async function patch(){
    try{
      if(!isDesktop())throw Error("Patch export requires the desktop app.");
      const destination=await save({defaultPath:commit.hash.slice(0,12)+".patch",filters:[{name:"Patch",extensions:["patch","diff"]}]});
      if(!destination)return;
      setBusy(true);
      await request(repo.path,"commit_context",commit.hash,JSON.stringify({operation:"patch",destination}));
      onClose();
    }catch(e){setError(String(e));setDialog("error");}finally{setBusy(false);}
  }
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");
    try{
      if(repo.demo)throw Error("Open a local repository to run this operation.");
      await request(repo.path,"commit_context",commit.hash,JSON.stringify({operation:dialog,name:name.trim(),mode,allowPublished:allow}));
      onAction?.("refresh_history");onClose();
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const act=fn=>()=>{onClose();fn();};
  const titles={branch:"New branch",tag:"New tag",checkout:"Checkout revision",reset:"Reset current branch",parent:"Choose parent commit",child:"Choose child commit",error:"Commit action"};
  const modal=useRef(null);
  useEffect(()=>{if(dialog&&modal.current&&!modal.current.open)modal.current.showModal();},[dialog]);
  return createPortal(<>
    {!dialog&&<><button className="history-context-dismiss" aria-label="Close commit actions" onClick={onClose}/>
      <div ref={menu} className="history-context-menu commit-context-menu" role="menu" aria-label={`Actions for ${commit.subject}`}
        style={{left:coords.x,top:coords.y}}>
        {onCompare&&<button role="menuitem" onClick={act(onCompare)}>Compare Versions</button>}
        <button role="menuitem" onClick={copy}>Copy Revision Number</button>
        <button role="menuitem" onClick={patch} disabled={busy}>Create Patch…</button>
        <button role="menuitem" onClick={act(()=>onAction?.("cherry_pick",commit.hash))}>Cherry-pick</button>
        <div className="history-context-separator"/>
        <button role="menuitem" onClick={()=>openDialog("checkout")}>Checkout Revision</button>
        <button role="menuitem" onClick={act(()=>onInspect("tree",commit.hash))}>Show Repository at Revision</button>
        <button role="menuitem" onClick={act(()=>onInspect("local",commit.hash))}>Compare with Local</button>
        <div className="history-context-separator"/>
        <button role="menuitem" disabled={!repo.branch} onClick={()=>openDialog("reset")}>Reset Current Branch to Here…</button>
        <button role="menuitem" onClick={act(()=>onAction?.("revert",commit.hash))}>Revert Commit</button>
        <div className="history-context-separator"/>
        <button role="menuitem" onClick={()=>openDialog("branch")}>New Branch…</button>
        <button role="menuitem" onClick={()=>openDialog("tag")}>New Tag…</button>
        <button role="menuitem" disabled={!commit.parents} onClick={()=>navigate("parent")}>Go to Parent Commit</button>
        <button role="menuitem" onClick={()=>navigate("child")}>Go to Child Commit</button>
      </div></>}
    {dialog&&<dialog ref={modal} className="confirm-dialog commit-operation-dialog" onCancel={onClose} aria-label={titles[dialog]}>
      <h2>{titles[dialog]}</h2><p><code>{commit.hash.slice(0,12)}</code> · {commit.subject}</p>
      {["parent","child"].includes(dialog)?<>
        {choices.length?choices.map(c=><button key={c.hash} className="commit-choice" onClick={()=>{onNavigate(c);onClose();}}>{c.hash.slice(0,10)} · {c.subject}</button>):<p>No {dialog} commits found.</p>}
        {error&&<p role="alert">{error}</p>}<button className="secondary" onClick={onClose}>Close</button>
      </>:dialog==="error"?<><p role="alert">{error}</p><button className="secondary" onClick={onClose}>Close</button></>:
      <form onSubmit={submit}>
        {["branch","tag"].includes(dialog)&&<label>Name<input autoFocus required value={name} onChange={e=>setName(e.target.value)}/></label>}
        {dialog==="checkout"&&<p>Check out this revision with detached HEAD. Commit or stash local changes first.</p>}
        {dialog==="reset"&&<>
          <p>Move <b>{repo.branch}</b> to <code>{commit.hash.slice(0,12)}</code>. A recovery reference will be saved.</p>
          <label>Reset mode<select value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="keep">Keep working files and index changes when possible</option>
            <option value="soft">Soft · leave index and files unchanged</option>
            <option value="mixed">Mixed · reset index, keep working files</option>
          </select></label>
          <label><input type="checkbox" checked={allow} onChange={e=>setAllow(e.target.checked)}/> Allow rewriting published commits</label>
        </>}
        {error&&<p role="alert">{error}</p>}
        <div><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="primary" disabled={busy||(["branch","tag"].includes(dialog)&&!name.trim())}>Confirm</button></div>
      </form>}
    </dialog>}
  </>,document.querySelector(".app-shell")||document.body);
}
