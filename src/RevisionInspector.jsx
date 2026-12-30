import React, {useEffect,useState} from "react";
import {FileCode2, GitCompare, CircleAlert} from "lucide-react";
import {request} from "./api";
import PanelWindow from "./PanelWindow";
import {ResizeHandle} from "./LayoutControls.jsx";
import {readStored,writeStored} from "./workspace";
import ReviewSteps from "./ReviewSteps";
import ReviewScroll from "./ReviewScroll";
import {reviewShortcuts} from "./reviewNavigation";

export default function RevisionInspector({repo,target,base="",renderDiff,onAction,commitIndex=0,commitCount=0,onCommitStep}) {
  const [detail,setDetail]=useState(null), [file,setFile]=useState(""), [content,setContent]=useState(null), [error,setError]=useState("");
  const selectionKey="branchdesk.revisionFile:"+JSON.stringify([repo.path,target,base]);
  const [detailKey,setDetailKey]=useState(""),[contentKey,setContentKey]=useState("");
  const fileKey=JSON.stringify([repo.path,target,base,file]);
  function chooseFile(path){setContent(null);setError("");setFile(path);writeStored(selectionKey,path);}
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
    let live=true;setContent(null);
    if(!file||!detail||detailKey!==selectionKey)return;
    if(repo.demo){
      setContent({original:"export const enabled = false;\n",modified:"export const enabled = true;\n"});setContentKey(fileKey);return;
    }
    request(repo.path,"revision_content",file,JSON.stringify({base:detail.base,target:detail.target}))
      .then(c=>{if(live){setContent(c);setContentKey(fileKey);}}).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,file,detail,detailKey,selectionKey]);
  if(error)return <div className="empty-list"><CircleAlert size={16}/> {error}</div>;
  if(!target)return <div className="empty-list">Select a commit to inspect its changes.</div>;
  if(!detail||detailKey!==selectionKey)return <div className="empty-list">Loading revision…</div>;
  const fileIndex=detail.files.findIndex(f=>f.path===file);
  return <PanelWindow id="revision-inspector" title={base?"Comparison":"Commit details"} className="revision-inspector" dockAxis="y">
    <div className="panel-title"><GitCompare size={16}/> {base?"Comparison":"Commit changes"} <span className="count">{detail.files.length}</span>
      {onCommitStep&&<ReviewSteps label="Commit" index={commitIndex} count={commitCount} onStep={onCommitStep} shortcut={reviewShortcuts.commit}/>}
      <ReviewSteps label="File" index={fileIndex} count={detail.files.length} onStep={i=>chooseFile(detail.files[i].path)} shortcut={reviewShortcuts.file}/>
      {!base&&onAction&&<div className="revision-actions"><button onClick={()=>onAction("cherry_pick",target)}>Cherry-pick</button><button onClick={()=>onAction("revert",target)}>Revert</button></div>}</div>
    <div className="revision-body" style={{"--revision-files-width":filesWidth+"px"}}>
      <div className="revision-files">{detail.files.map(f=><button key={f.path} className={"revision-file "+(file===f.path?"active":"")} onClick={()=>chooseFile(f.path)}>
        <FileCode2 size={15}/><span>{f.path}</span><code>{f.status}</code></button>)}</div>
      <ResizeHandle label="Resize revision files" value={filesWidth} min={155} max={520} onChange={setFilesWidth}/>
      <ReviewScroll key={fileKey} identity={[repo.path,target,base,file]} className="revision-diff" ready={!!content&&contentKey===fileKey}>
        {contentKey!==fileKey?<div className="empty-list">{detail.files.length?"Loading diff…":"No changed files."}</div>:
        content?.tooLarge?<div className="empty-list" role="status">File exceeds the 2 MiB preview limit.</div>:
        content?.binary?<div className="empty-list">Binary file. Text comparison is unavailable.</div>:
        content?renderDiff(content):<div className="empty-list">{detail.files.length?"Loading diff…":"No changed files."}</div>}</ReviewScroll>
    </div>
  </PanelWindow>;
}
