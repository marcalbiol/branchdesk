import React,{useEffect,useRef,useState} from "react";
import {request} from "./api";

export default function CommitRevisionView({repo,kind,hash,renderDiff,onClose}){
  const dialog=useRef(null);
  const [files,setFiles]=useState([]),[file,setFile]=useState(""),[content,setContent]=useState(null);
  const [error,setError]=useState(""),[truncated,setTruncated]=useState(false);
  useEffect(()=>{dialog.current.showModal();},[]);
  useEffect(()=>{
    let active=true;setFiles([]);setFile("");setError("");setTruncated(false);
    if(repo.demo){setFiles(["src/services/auth.service.ts"]);return;}
    request(repo.path,kind==="tree"?"commit_tree":"commit_compare",hash).then(data=>{
      if(!active)return;
      const paths=kind==="tree"?data.paths:data.map(row=>row.path);
      setFiles(paths);setTruncated(!!data.truncated);
    }).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[repo.path,repo.demo,kind,hash]);
  useEffect(()=>{
    let active=true;setContent(null);
    if(!file)return;
    if(repo.demo){setContent({original:"",modified:"Example file"});return;}
    request(repo.path,kind==="tree"?"commit_file":"commit_local_file",hash,file)
      .then(data=>{if(active)setContent(data);}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[repo.path,repo.demo,kind,hash,file]);
  return <dialog ref={dialog} className="commit-revision-view" onCancel={onClose} aria-label={kind==="tree"?"Repository at revision":"Compare with local"}>
    <header><h2>{kind==="tree"?"Repository at revision":"Compare with local"} · {hash.slice(0,12)}</h2>
      <button className="secondary" onClick={onClose}>Close</button></header>
    {kind==="local"&&<p>Tracked files compared with the working tree.</p>}
    {error&&<p role="alert">{error}</p>}
    {truncated&&<p>Showing the first 5,000 files.</p>}
    <div className="commit-revision-body"><div className="revision-files">
      {files.map(path=><button key={path} className={"revision-file "+(path===file?"active":"")} onClick={()=>setFile(path)}>{path}</button>)}
      {!files.length&&!error&&<p>No files to display.</p>}
    </div><div className="revision-diff">{!file?<p>Select a file.</p>:!content?<p>Loading file…</p>:
      content.binary||content.tooLarge?<p>File preview unavailable.</p>:renderDiff(content)}</div></div>
  </dialog>;
}
