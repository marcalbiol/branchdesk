import React, {useEffect,useRef,useState} from "react";
import {FileCode2, GitCompare, CircleAlert, X} from "lucide-react";
import {request} from "./api";
import PanelWindow from "./PanelWindow";
import {formatCommitDate} from "./commitDate";
import {ResizeHandle} from "./LayoutControls.jsx";
import {readStored,writeStored} from "./workspace";
import ReviewSteps from "./ReviewSteps";
import ReviewScroll from "./ReviewScroll";
import {reviewShortcuts} from "./reviewNavigation";

function FileDiffDialog({file,onClose,children}) {
  const dialog=useRef(null);
  useEffect(()=>{dialog.current.showModal();},[]);
  return <dialog ref={dialog} className="file-diff-dialog" aria-label="File diff" onClose={onClose}>
    <header>
      <h2 title={file}>{file}</h2>
      <button className="icon-btn" aria-label="Close file diff" onClick={()=>dialog.current.close()}><X size={17}/></button>
    </header>
    {children}
  </dialog>;
}

export default function RevisionInspector({repo,target,base="",renderDiff,onAction,commitIndex=0,commitCount=0,onCommitStep,commit}) {
  const sideInspector=commit!==undefined;
  const [diffTarget,setDiffTarget]=useState(null);
  const [detail,setDetail]=useState(null), [file,setFile]=useState(""), [content,setContent]=useState(null), [error,setError]=useState("");
  const [contentError,setContentError]=useState("");
  const selectionKey="branchdesk.revisionFile:"+JSON.stringify([repo.path,target,base]);
  const diffOpen=diffTarget===selectionKey;
  const [detailKey,setDetailKey]=useState(""),[contentKey,setContentKey]=useState("");
  const fileKey=JSON.stringify([repo.path,target,base,file]);
  function chooseFile(path){
    if(path!==file){setContent(null);setContentError("");setFile(path);}
    writeStored(selectionKey,path);
  }
  function showDiff(path){
    if(!path)return;
    chooseFile(path);
    setDiffTarget(selectionKey);
  }
  function restoreFile(files){
    const saved=readStored(selectionKey,"");
    setFile(files.find(f=>f.path===saved)?.path||files[0]?.path||"");
  }
  const [filesWidth,setFilesWidth]=useState(()=>readStored("branchdesk.revisionFilesWidth",280));
  useEffect(()=>{writeStored("branchdesk.revisionFilesWidth",filesWidth);},[filesWidth]);
  useEffect(()=>{
    let live=true;setDetail(null);setContent(null);setError("");setFile("");
    if(!target)return;
    if(repo.demo){
      const d={base:"",target,files:[{path:"src/services/auth.service.ts",status:"M"}]};
      setDetail(d);setDetailKey(selectionKey);restoreFile(d.files);return;
    }
    request(repo.path,"revision_files",target,base).then(d=>{
      if(live){setDetail(d);setDetailKey(selectionKey);restoreFile(d.files);}
    }).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,target,base]);
  useEffect(()=>{
    let live=true;setContent(null);setContentError("");
    if((sideInspector&&!diffOpen)||!file||!detail||detailKey!==selectionKey)return;
    if(repo.demo){
      setContent({original:"export const enabled = false;\n",modified:"export const enabled = true;\n"});setContentKey(fileKey);return;
    }
    const basePath=detail.files.find(f=>f.path===file)?.oldPath||file;
    request(repo.path,"revision_content",file,JSON.stringify({base:detail.base,target:detail.target,basePath}))
      .then(c=>{if(live){setContent(c);setContentKey(fileKey);}}).catch(e=>{if(live)setContentError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,file,detail,detailKey,selectionKey,sideInspector,diffOpen]);
  const files=detailKey===selectionKey?detail?.files??[]:[];
  const status=error?<div className="empty-list" role="alert"><CircleAlert size={16}/> {error}</div>:
    !target?<div className="empty-list">Select a commit to inspect its changes.</div>:
    !detail||detailKey!==selectionKey?<div className="empty-list" role="status">Loading revision…</div>:null;
  const filesList=<div className="revision-files" aria-label="Changed files">{files.map(f=><button key={f.path}
    className={"revision-file "+(file===f.path?"active":"")} aria-pressed={file===f.path} title={f.path}
    onClick={()=>chooseFile(f.path)} onDoubleClick={sideInspector?()=>showDiff(f.path):undefined}
    onKeyDown={sideInspector?event=>{
      if(event.key==="Enter"){event.preventDefault();showDiff(f.path);}
    }:undefined}>
    <FileCode2 size={15}/><span>{f.oldPath?`${f.oldPath} → ${f.path}`:f.path}</span><code>{f.status}</code></button>)}</div>;
  const actions=!base&&target&&onAction&&<div className="revision-actions">
    <button onClick={()=>onAction("cherry_pick",target)}>Cherry-pick</button>
    <button onClick={()=>onAction("revert",target)}>Revert</button>
  </div>;
  const diff=<ReviewScroll key={fileKey} identity={[repo.path,target,base,file]} className="revision-diff" ready={!!content&&contentKey===fileKey}>
    {contentError?<div className="empty-list" role="alert">{contentError}</div>:
    contentKey!==fileKey||!content?<div className="empty-list">{files.length?"Loading diff…":"No changed files."}</div>:
    content.tooLarge?<div className="empty-list" role="status">File exceeds the 2 MiB preview limit.</div>:
    content.binary?<div className="empty-list">Binary file. Text comparison is unavailable.</div>:
    renderDiff(content)}
  </ReviewScroll>;
  if(sideInspector)return <PanelWindow id="revision-inspector" title="Commit details" className="revision-inspector commit-inspector-window">
    <section className="branch-commit-files" aria-labelledby="branch-commit-files-title" onKeyDown={event=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="d"&&file){
        event.preventDefault();
        showDiff(file);
      }
    }}>
      <header className="branch-files-header">
        <h2 id="branch-commit-files-title">Changed files <span className="count">{files.length}</span></h2>
        <button className="secondary" disabled={!files.length} title="Show Diff (Ctrl+D)" onClick={()=>showDiff(file)}>Show Diff</button>
      </header>
      {status??(files.length?filesList:<div className="empty-list">No changed files.</div>)}
      <ReviewSteps label="File" index={files.findIndex(item=>item.path===file)} count={files.length}
        onStep={index=>chooseFile(files[index].path)} shortcut={diffOpen?undefined:reviewShortcuts.file}/>
    </section>
    <section className="branch-commit-details" aria-labelledby="branch-commit-details-title">
      <h2 id="branch-commit-details-title">Commit details</h2>
      {commit&&<div className="branch-commit-summary">
        <strong>{commit.subject}</strong>
        <p>{commit.author} · <time dateTime={commit.date}>{formatCommitDate(commit.date)}</time></p>
        <code title={commit.hash}>{commit.hash.slice(0,12)}</code>
        <div className="branch-commit-actions">
          <ReviewSteps label="Commit" index={commitIndex} count={commitCount} onStep={onCommitStep}
            shortcut={diffOpen?undefined:reviewShortcuts.commit}/>
          {actions}
        </div>
      </div>}
    </section>
    {diffOpen&&<FileDiffDialog file={file} onClose={()=>setDiffTarget(null)}>{diff}</FileDiffDialog>}
  </PanelWindow>;
  if(status)return status;
  const fileIndex=files.findIndex(f=>f.path===file);
  return <PanelWindow id="revision-inspector" title={base?"Comparison":"Commit details"} className="revision-inspector" dockAxis="y">
    <div className="panel-title"><GitCompare size={16}/> {base?"Comparison":"Commit changes"} <span className="count">{detail.files.length}</span>
      {onCommitStep&&<ReviewSteps label="Commit" index={commitIndex} count={commitCount} onStep={onCommitStep} shortcut={reviewShortcuts.commit}/>}
      <ReviewSteps label="File" index={fileIndex} count={detail.files.length} onStep={i=>chooseFile(detail.files[i].path)} shortcut={reviewShortcuts.file}/>
      {actions}</div>
    <div className="revision-body" style={{"--revision-files-width":filesWidth+"px"}}>
      {filesList}
      <ResizeHandle label="Resize revision files" value={filesWidth} min={155} max={520} onChange={setFilesWidth}/>
      {diff}
    </div>
  </PanelWindow>;
}
