import React, {useEffect,useState} from "react";
import {FileCode2, GitCompare, CircleAlert} from "lucide-react";
import {request} from "./api";
import PanelWindow from "./PanelWindow";
import {ResizeHandle} from "./LayoutControls.jsx";
import {readStored,writeStored} from "./workspace";

export default function RevisionInspector({repo,target,base="",renderDiff,onAction}) {
  const [detail,setDetail]=useState(null), [file,setFile]=useState(""), [content,setContent]=useState(null), [error,setError]=useState("");
  const [filesWidth,setFilesWidth]=useState(()=>readStored("branchdesk.revisionFilesWidth",280));
  useEffect(()=>{writeStored("branchdesk.revisionFilesWidth",filesWidth);},[filesWidth]);
  useEffect(()=>{
    let live=true;setDetail(null);setContent(null);setError("");setFile("");
    if(!target)return;
    if(repo.demo){
      const d={base:"",target,files:[{path:"src/services/auth.service.ts",status:"M"}]};
      setDetail(d);setFile(d.files[0].path);return;
    }
    request(repo.path,"revision_files",target,base).then(d=>{
      if(live){setDetail(d);setFile(d.files[0]?.path||"");}
    }).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,target,base]);
  useEffect(()=>{
    let live=true;setContent(null);
    if(!file||!detail)return;
    if(repo.demo){
      setContent({original:"export const enabled = false;\n",modified:"export const enabled = true;\n"});return;
    }
    request(repo.path,"revision_content",file,JSON.stringify({base:detail.base,target:detail.target}))
      .then(c=>{if(live)setContent(c);}).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,file,detail]);
  if(error)return <div className="empty-list"><CircleAlert size={16}/> {error}</div>;
  if(!target)return <div className="empty-list">Select a commit to inspect its changes.</div>;
  if(!detail)return <div className="empty-list">Loading revision…</div>;
  return <PanelWindow id="revision-inspector" title={base?"Comparison":"Commit details"} className="revision-inspector" dockAxis="y">
    <div className="panel-title"><GitCompare size={16}/> {base?"Comparison":"Commit changes"} <span className="count">{detail.files.length}</span>
      {!base&&onAction&&<div className="revision-actions"><button onClick={()=>onAction("cherry_pick",target)}>Cherry-pick</button><button onClick={()=>onAction("revert",target)}>Revert</button></div>}</div>
    <div className="revision-body" style={{"--revision-files-width":filesWidth+"px"}}>
      <div className="revision-files">{detail.files.map(f=><button key={f.path} className={"revision-file "+(file===f.path?"active":"")} onClick={()=>setFile(f.path)}>
        <FileCode2 size={15}/><span>{f.path}</span><code>{f.status}</code></button>)}</div>
      <ResizeHandle label="Resize revision files" value={filesWidth} min={155} max={520} onChange={setFilesWidth}/>
      <div className="revision-diff">{content?.tooLarge?<div className="empty-list" role="status">File exceeds the 2 MiB preview limit.</div>:
        content?.binary?<div className="empty-list">Binary file. Text comparison is unavailable.</div>:
        content?renderDiff(content):<div className="empty-list">{detail.files.length?"Loading diff…":"No changed files."}</div>}</div>
    </div>
  </PanelWindow>;
}
