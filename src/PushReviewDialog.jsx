import React,{useEffect,useRef,useState} from "react";
import {ArrowUpFromLine,ChevronDown,FileCode2,GitBranch,ShieldAlert,X} from "lucide-react";
import {request,cancelReads} from "./api";
import {demoContents,demoLog} from "./demo";
import "./push-review.css";

// The preview is valid only for the repository, branch and destination it describes.
export default function PushReviewDialog({repo,branch="",onClose,onDone,renderDiff}) {
  const dialog=useRef(null), sequence=useRef(0), detailSequence=useRef(0), contentSequence=useRef(0);
  const [preview,setPreview]=useState(null), [remote,setRemote]=useState(""), [destination,setDestination]=useState("");
  const [dirty,setDirty]=useState(false), [loading,setLoading]=useState(false), [busy,setBusy]=useState(false);
  const [error,setError]=useState(""), [menu,setMenu]=useState(false), [forceConfirm,setForceConfirm]=useState(false);
  const [warning,setWarning]=useState("");
  const [setUpstream,setSetUpstream]=useState(false), [selected,setSelected]=useState("");
  const [files,setFiles]=useState(null), [file,setFile]=useState(""), [content,setContent]=useState(null);
  const [detailError,setDetailError]=useState("");

  async function load(target={}, localBranch=branch) {
    const id=++sequence.current;
    ++detailSequence.current;++contentSequence.current;
    setLoading(true);setError("");setDirty(true);setFiles(null);setContent(null);setFile("");
    setMenu(false);setForceConfirm(false);
    try {
      const data=repo.demo ? {
        branch:localBranch||repo.branch,head:demoLog[0].hash,remotes:repo.remotes||["origin"],
        remote:target.remote||repo.remotes?.[0]||"origin",destination:target.destination||localBranch||repo.branch,
        remoteHead:demoLog[2].hash,token:"demo",commits:demoLog.slice(0,2),truncated:false,
        hasUpstream:true,forceAllowed:!["main","master"].includes(target.destination||localBranch||repo.branch)
      } : await request(repo.path,"push_review_preview",localBranch,JSON.stringify(target));
      if(id!==sequence.current)return;
      setPreview(data);setRemote(data.remote);setDestination(data.destination);
      setSelected("");setDirty(false);setSetUpstream(!data.hasUpstream);
    } catch(e) {if(id===sequence.current)setError(String(e));}
    finally {if(id===sequence.current)setLoading(false);}
  }
  useEffect(()=>{
    dialog.current.showModal();
    return()=>{++sequence.current;++detailSequence.current;++contentSequence.current;cancelReads(["push_review_preview","push_review_files"]);};
  },[]);
  useEffect(()=>{
    setPreview(null);setRemote(repo.remotes?.includes("origin")?"origin":repo.remotes?.[0]||"");
    setDestination(branch||repo.branch||"");
    load();
    return()=>{++sequence.current;++detailSequence.current;++contentSequence.current;};
  },[repo.path,branch]);

  useEffect(()=>{
    const id=++detailSequence.current;
    ++contentSequence.current;
    setFiles(null);setFile("");setContent(null);setDetailError("");
    if(!preview||dirty||!preview.remote)return;
    const job=repo.demo ? Promise.resolve({
      base:preview.remoteHead,target:selected||preview.head,
      files:Object.keys(demoContents).map(path=>({path,status:"M"}))
    }) : selected
      ? request(repo.path,"revision_files",selected)
      : request(repo.path,"push_review_files","",JSON.stringify(preview));
    job.then(data=>{
      if(id!==detailSequence.current)return;
      setFiles({...data,base:selected?data.base:(preview.remoteHead||""),target:selected||preview.head});
    }).catch(e=>{if(id===detailSequence.current)setDetailError(String(e));});
    return()=>{++detailSequence.current;};
  },[repo.path,repo.demo,preview,selected,dirty]);
  useEffect(()=>{
    const id=++contentSequence.current;
    setContent(null);
    if(!files||!file)return;
    if(repo.demo){setContent(demoContents[file]);return;}
    const oldPath=files.files.find(f=>f.path===file)?.oldPath||file;
    request(repo.path,"revision_content",file,JSON.stringify({base:files.base,target:files.target,basePath:oldPath}))
      .then(data=>{if(id===contentSequence.current)setContent(data);})
      .catch(e=>{if(id===contentSequence.current)setDetailError(String(e));});
    return()=>{++contentSequence.current;};
  },[repo.path,repo.demo,files,file]);

  function editTarget(kind,value){
    if(kind==="remote")setRemote(value);else setDestination(value);
    setDirty(true);setMenu(false);setForceConfirm(false);
  }
  async function push(force) {
    if(!preview||dirty||busy||!preview.remote||force&&!preview.forceAllowed)return;
    setMenu(false);
    if(force&&!forceConfirm){setForceConfirm(true);return;}
    setBusy(true);setError("");
    let result;
    try {
      if(!repo.demo)result=await request(repo.path,"push_review_execute",preview.branch,JSON.stringify({
        remote:preview.remote,destination:preview.destination,head:preview.head,remoteHead:preview.remoteHead,
        token:preview.token,force,setUpstream
      }));
    } catch(e) {
      setError(String(e));setDirty(true);setForceConfirm(false);return;
    } finally {setBusy(false);}
    try {await onDone?.(result||null);} catch(e) {
      setWarning("Push succeeded. Refresh failed: "+String(e));return;
    }
    onClose();
  }
  function close(){if(!busy)onClose();}
  const ready=!!preview?.remote&&!dirty&&!loading&&!busy&&!warning;
  return <dialog ref={dialog} className="push-review-dialog" aria-label="Push commits" onCancel={e=>{
    e.preventDefault();if(menu)setMenu(false);else if(forceConfirm)setForceConfirm(false);else close();
  }}>
    <header className="push-review-header">
      <div><h2>Push commits</h2><p>Review outgoing commits and the destination before pushing.</p></div>
      <button className="icon-btn" aria-label="Close push review" onClick={close} disabled={busy}><X size={18}/></button>
    </header>
    <div className="push-review-target">
      <span className="push-review-branch"><GitBranch size={16}/> {preview?.branch||branch||repo.branch||"Current branch"}</span>
      <label>Remote <select value={remote} onChange={e=>editTarget("remote",e.target.value)} disabled={busy||loading||!(preview?.remotes||repo.remotes)?.length}>
        {!remote&&<option value="">No remote</option>}
        {(preview?.remotes||repo.remotes||[]).map(r=><option key={r} value={r}>{r}</option>)}
      </select></label>
      <label>Destination branch <input value={destination} onChange={e=>editTarget("destination",e.target.value)} disabled={busy||loading}/></label>
      <button className="secondary" disabled={busy||loading||!remote||!destination.trim()} onClick={()=>load({remote,destination})}>
        {loading?"Loading…":"Review target"}</button>
    </div>
    {error&&<p className="push-review-error" role="alert">{error}</p>}
    {warning&&<p className="push-review-warning" role="alert">{warning}</p>}
    {loading?<p role="status" className="push-review-message">Loading push preview…</p>:
      dirty?<p className="push-review-message">Review the destination again to continue.</p>:
      preview&&!preview.remote?<p className="push-review-message">Configure a remote before pushing.</p>:
      preview&&<div className="push-review-body">
        <section className="push-review-commits" aria-label="Outgoing commits">
          <h3>Commits <span>{preview.commits.length}{preview.truncated?"+":""}</span></h3>
          <button className={!selected?"active":""} onClick={()=>setSelected("")}>All outgoing files</button>
          {preview.commits.map(c=><button key={c.hash} className={selected===c.hash?"active":""} onClick={()=>setSelected(c.hash)}>
            <strong>{c.subject}</strong><small>{c.hash.slice(0,8)} · {c.author}</small>
          </button>)}
          {!preview.commits.length&&<p>No outgoing commits.</p>}
          {preview.truncated&&<p>Showing the first 100 commits.</p>}
        </section>
        <section className="push-review-files" aria-label="Changed files">
          <h3>Files {files&&<span>{files.files.length}{files.truncated?"+":""}</span>}</h3>
          {detailError?<p role="alert">{detailError}</p>:!files?<p>Loading files…</p>:
            files.files.length?files.files.map(f=><button key={f.path} className={file===f.path?"active":""} onClick={()=>setFile(f.path)}>
              <FileCode2 size={15}/><span>{f.oldPath?`${f.oldPath} → ${f.path}`:f.path}</span><small>{f.status}</small>
            </button>):<p>No changed files.</p>}
          {files?.truncated&&<p>Showing the first 5,000 files.</p>}
        </section>
        <section className="push-review-diff" aria-label="File preview">
          {!file?<p>Select a file to preview its changes.</p>:!content?<p>Loading diff…</p>:
            content.binary||content.tooLarge?<p>File preview unavailable.</p>:
            renderDiff?renderDiff(content):<pre>{content.modified}</pre>}
        </section>
      </div>}
    {forceConfirm&&<div className="push-review-warning" role="alert"><ShieldAlert size={18}/>
      <span>Force push may replace remote commits. Confirm to push with a lease against the reviewed remote commit.</span>
      <button className="secondary" onClick={()=>setForceConfirm(false)} disabled={busy}>Cancel force</button>
    </div>}
    <footer className="push-review-footer">
      <label><input type="checkbox" checked={setUpstream} onChange={e=>setSetUpstream(e.target.checked)} disabled={busy}/> Set upstream</label>
      <div className="push-review-actions">
        <button className="secondary" onClick={close} disabled={busy}>{warning?"Close":"Cancel"}</button>
        <div className="push-review-split">
          <button className="primary" disabled={!ready} onClick={()=>push(forceConfirm)}><ArrowUpFromLine size={15}/>
            {busy?"Pushing…":forceConfirm?"Confirm force push":"Push"}</button>
          <button className="primary" aria-label="Push options" aria-expanded={menu} disabled={!ready}
            onClick={()=>{setMenu(!menu);setForceConfirm(false);}}><ChevronDown size={16}/></button>
          {menu&&<div className="push-review-menu" role="menu">
            <button role="menuitem" onClick={()=>{setMenu(false);setForceConfirm(false);push(false);}}>Push</button>
            <button role="menuitem" disabled={!preview?.forceAllowed} onClick={()=>{setMenu(false);setForceConfirm(true);}}>Force Push</button>
          </div>}
        </div>
      </div>
    </footer>
  </dialog>;
}
