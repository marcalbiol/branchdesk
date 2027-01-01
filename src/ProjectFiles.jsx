import React,{useEffect,useMemo,useState,lazy,Suspense} from "react";
import {Bookmark,ChevronDown,ChevronRight,Folder,FolderOpen,RefreshCw,Link,PanelLeftClose,PanelLeftOpen,Eye,EyeOff,ShieldAlert,Search} from "lucide-react";
import {request} from "./api";
import PanelWindow from "./PanelWindow";
import {demoContents} from "./demo";
import {readStored,writeStored} from "./workspace";
import {draftKey} from "./useFileDrafts";
import {fileTreeStatus,statusLabel} from "./fileTreeStatus";
import {isHiddenPath,isSensitivePath} from "./projectFilePolicy";
import QuickFileOpen from "./QuickFileOpen";
import FileTypeIcon from "./FileTypeIcon";
import MediaReview from "./MediaReview.jsx";
import {isMediaPath} from "./mediaReview.js";
import {openEditor} from "./externalTools";
const ProjectFileEditor=lazy(()=>import("./ProjectFileEditor"));

function demoList(parent) {
  const entries=new Map();
  for(const path of Object.keys(demoContents)) {
    const prefix=parent?parent+"/":"";
    if(!path.startsWith(prefix))continue;
    const rest=path.slice(prefix.length),name=rest.split("/")[0];
    if(name)entries.set(name,{name,path:prefix+name,kind:rest.includes("/")?"directory":"file"});
  }
  return {entries:[...entries.values()].sort((a,b)=>(a.kind!=="directory")-(b.kind!=="directory")||a.name.localeCompare(b.name)),truncated:false};
}

function Directory({repo,path,expanded,onToggle,selected,onSelect,refresh,statuses,showHidden,onFileHistoryMenu,depth=0}) {
  const [result,setResult]=useState(null),[error,setError]=useState("");
  useEffect(()=>{
    let live=true;setResult(null);setError("");
    Promise.resolve(repo.demo?demoList(path):request(repo.path,"project_files",path,showHidden?"show-hidden":""))
      .then(data=>{if(live)setResult(data);}).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,path,refresh,showHidden]);
  return <div role="group">
    {error&&<p role="alert" className="file-tree-message">{error}</p>}
    {!result&&!error&&<p className="file-tree-message">Loading…</p>}
    {result?.entries.filter(entry=>showHidden||entry.kind!=="directory"||!isHiddenPath(entry.path)).map(entry=>{
      const directory=entry.kind==="directory",open=!!expanded[entry.path],status=statuses.get(entry.path);
      return <React.Fragment key={entry.path}>
        <button role="treeitem" aria-expanded={directory?open:undefined} aria-selected={!directory&&selected===entry.path}
          disabled={!directory&&entry.kind!=="file"} className={"file-tree-row "+(selected===entry.path?"selected":"")}
          style={{paddingLeft:10+depth*16}} title={entry.path+(status?" · "+statusLabel[status]:"")}
          aria-description={status?statusLabel[status]:undefined}
          onContextMenu={event=>{if(entry.kind==="file")onFileHistoryMenu(event,entry.path,"file");}}
          onClick={()=>directory?onToggle(entry.path):onSelect(entry.path)}>
          {directory?(open?<ChevronDown size={13}/>:<ChevronRight size={13}/>):<span className="tree-spacer"/>}
          {directory?(open?<FolderOpen size={16}/>:<Folder size={16}/>):entry.kind==="link"?<Link size={16}/>:<FileTypeIcon path={entry.path} size={16}/>}
          <span className={"file-tree-name "+(status||"")}>{entry.name}{!directory&&isSensitivePath(entry.path)&&<ShieldAlert size={12} aria-label="Sensitive file"/>}</span>
          {status&&<span aria-hidden="true" className={"file-tree-status "+status}>{directory||status==="draft"?"●":({modified:"M",added:"A",deleted:"D",conflict:"!"})[status]}</span>}
        </button>
        {directory&&open&&<Directory {...{repo,expanded,onToggle,selected,onSelect,refresh,statuses,showHidden,onFileHistoryMenu}} path={entry.path} depth={depth+1}/>}
      </React.Fragment>;
    })}
    {result?.truncated&&<p className="file-tree-message">Directory limited to 2,000 entries.</p>}
    {result?.entries.length===0&&<p className="file-tree-message">Empty directory</p>}
  </div>;
}

export default function ProjectFiles({repo,onClose,drafts,draftCount,updateDraft,onSaved,onPackageOpen,onRunScript,runningPackageScripts,runningPackagePath,theme,searchOpen,onSearchOpen,onFileHistory,onFileHistoryMenu,fileJump,onLocation,onLocationPosition,onBookmark,isBookmarked,onCompare,settings}) {
  const [narrow,setNarrow]=useState(()=>window.matchMedia("(max-width:800px)").matches);
  useEffect(()=>{
    const media=window.matchMedia("(max-width:800px)"),change=()=>setNarrow(media.matches);
    media.addEventListener("change",change);return()=>media.removeEventListener("change",change);
  },[]);
  const storageKey="branchdesk.projectFiles:"+(repo.demo?"example":repo.path);
  const [state,setState]=useState(()=>readStored(storageKey,{expanded:{},selected:""}));
  const treeVisible=state.treeVisible!==false;
  const [refresh,setRefresh]=useState(0),[preview,setPreview]=useState(null),[error,setError]=useState("");
  const [showHidden,setShowHidden]=useState(false),[confirmed,setConfirmed]=useState("");
  const [location,setLocation]=useState(null);
  const fileReference={kind:"file",path:state.selected};
  const sensitive=isSensitivePath(state.selected);
  const hidden=isHiddenPath(state.selected);
  const statuses=useMemo(()=>{
    const project=repo.demo?"example":repo.path;
    const paths=[...drafts.current.keys()].map(key=>JSON.parse(key)).filter(([p])=>p===project).map(([,path])=>path);
    return fileTreeStatus(repo.changes,paths);
  },[repo.changes,repo.demo,repo.path,drafts,draftCount]);
  useEffect(()=>{writeStored(storageKey,state);},[storageKey,state]);
  useEffect(()=>{
    let live=true;setPreview(null);setError("");
    const draft=drafts.current.get(draftKey(repo,state.selected));
    if(state.selected&&(!hidden||showHidden)&&(!sensitive||confirmed===state.selected))Promise.resolve(!repo.demo&&isMediaPath(state.selected)?{media:true}:draft?{modified:draft.original}:repo.demo?{modified:demoContents[state.selected]?.modified||""}:
      request(repo.path,"project_file_preview",state.selected,JSON.stringify({showHidden,sensitiveConfirmed:confirmed===state.selected})))
      .then(data=>{if(live)setPreview(data);}).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,state.selected,refresh,showHidden,confirmed]);
  const key=draftKey(repo,state.selected);
  function selectFile(path,target=null) {
    setLocation(target);
    if(path===state.selected){onSearchOpen(false);return;}
    setConfirmed("");setPreview(null);setError("");
    const parts=path.split("/");parts.pop();
    setState(s=>{
      const expanded={...s.expanded};
      for(let i=1;i<=parts.length;i++)expanded[parts.slice(0,i).join("/")]=true;
      return {...s,expanded,selected:path};
    });
    onSearchOpen(false);
  }
  useEffect(()=>{
    if(fileJump)selectFile(fileJump.path,fileJump);
  },[fileJump]);
  useEffect(()=>{
    if(state.selected&&preview&&!error)onLocation(fileReference);
  },[state.selected,preview,error]);
  function treeKeys(e) {
    if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    const rows=[...e.currentTarget.querySelectorAll('[role="treeitem"]:not(:disabled)')];
    const i=rows.indexOf(document.activeElement);if(i<0)return;
    const row=rows[i],open=row.getAttribute("aria-expanded");
    if(e.key==="ArrowRight"&&open==="false")row.click();
    else if(e.key==="ArrowRight"&&open==="true")rows[i+1]?.focus();
    else if(e.key==="ArrowLeft"&&open==="true")row.click();
    else if(e.key==="ArrowLeft"){
      const group=row.parentElement, parent=group?.previousElementSibling;
      parent?.focus();
    } else if(e.key==="ArrowUp")rows[Math.max(0,i-1)]?.focus();
    else if(e.key==="ArrowDown")rows[Math.min(rows.length-1,i+1)]?.focus();
    else if(e.key==="Home")rows[0]?.focus();
    else if(e.key==="End")rows.at(-1)?.focus();
    e.preventDefault();
  }
  return <section className="project-files">
    <PanelWindow as="aside" id="project-files-tree" title="Project tree" className="project-files-tree" dockAxis={narrow?"y":"x"}
      visible={treeVisible}>
      <header><b>{repo.name}</b><button className="icon-btn" title="Refresh files" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/></button>
        <button className="icon-btn" title="Quick open file (Ctrl+P)" onClick={()=>onSearchOpen(true)}><Search size={15}/></button>
        <button className="icon-btn" title={showHidden?"Hide heavy folders":"Show hidden heavy folders"} aria-pressed={showHidden}
          onClick={()=>{setShowHidden(v=>!v);if(showHidden&&hidden){setConfirmed("");setState(s=>({...s,selected:""}));}}}>
          {showHidden?<Eye size={15}/>:<EyeOff size={15}/>}</button>
        <button className="icon-btn" title="Close project files" onClick={onClose}><PanelLeftClose size={15}/></button></header>
      <div id="project-tree" role="tree" aria-label="Project files" onKeyDown={treeKeys}>
        <Directory {...{repo,refresh,statuses,showHidden,onFileHistoryMenu}} path="" expanded={state.expanded} selected={state.selected}
          onToggle={path=>setState(s=>({...s,expanded:{...s.expanded,[path]:!s.expanded[path]}}))}
          onSelect={selectFile}/>
      </div>
    </PanelWindow>
    <PanelWindow as="article" id="project-file-preview" title="File preview" className="project-file-preview">
      <div className="file-location-actions">
        <button className="diff-stage" aria-controls="project-tree" aria-expanded={treeVisible}
          onClick={()=>setState(current=>({...current,treeVisible:current.treeVisible===false}))}>
          {treeVisible?<PanelLeftClose size={14}/>:<PanelLeftOpen size={14}/>}
          Project tree
        </button>
        {state.selected&&<>
          {!repo.demo&&<button className="diff-stage" onClick={()=>onFileHistory(state.selected)}>File history</button>}
          <button className="diff-stage" aria-label="Bookmark file" aria-pressed={isBookmarked(fileReference)}
            onClick={()=>onBookmark(fileReference)}><Bookmark size={14} fill={isBookmarked(fileReference)?"currentColor":"none"}/></button>
          <button className="diff-stage" onClick={()=>onCompare({path:state.selected})}>Compare text</button>
        </>}
      </div>
      {state.selected?hidden&&!showHidden?<p>Enable hidden folders to view this file.</p>:
          sensitive&&confirmed!==state.selected?<div className="sensitive-warning" role="alert"><ShieldAlert size={18}/>
            <p>This file may contain credentials or private keys. Open it only if you intend to view sensitive content.</p>
            <button className="secondary" onClick={()=>setConfirmed(state.selected)}>Show sensitive file</button></div>:
          error?<p role="alert">{error}</p>:preview?.media?<MediaReview repo={repo} items={[{path:state.selected,label:"Working tree"}]}
            showHidden={showHidden} sensitiveConfirmed={confirmed===state.selected}/>:
          preview?.tooLarge||preview?.binary?<><p>{preview.tooLarge?"File exceeds the 2 MiB text preview limit.":"Binary files cannot be previewed as text."}</p>
            {!repo.demo&&!sensitive&&<button className="secondary" onClick={async()=>{try{await openEditor(repo.path,state.selected,1,settings);}catch(e){setError(String(e.message||e));}}}>Open externally</button>}</>:preview?
          <Suspense fallback={<p>Loading editor…</p>}><ProjectFileEditor key={key} repo={repo} file={state.selected}
            settings={settings}
            onPackageOpen={onPackageOpen} onRunScript={onRunScript}
            location={location?.path===state.selected?location:null}
            onPosition={position=>onLocationPosition(fileReference,position)}
            onCompare={onCompare}
            runningScripts={runningPackagePath===state.selected?runningPackageScripts:undefined}
            initial={preview.modified||""} draft={drafts.current.get(key)} theme={theme} showHidden={showHidden} sensitiveConfirmed={sensitive&&confirmed===state.selected}
            onDraft={value=>updateDraft(key,value)} onReload={()=>setRefresh(n=>n+1)}
            onSaved={text=>{if(repo.demo&&demoContents[state.selected])demoContents[state.selected].modified=text;onSaved();}}/></Suspense>:
          <p>Loading…</p>:
        <p>Select a file to preview it.</p>}
    </PanelWindow>
    {searchOpen&&<QuickFileOpen repo={repo} showHidden={showHidden} onSelect={selectFile} onClose={()=>onSearchOpen(false)}/>}
  </section>;
}
