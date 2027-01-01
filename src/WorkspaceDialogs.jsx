import React, {useState} from "react";
import {X, Settings2, GitBranch, FolderOpen, Download, Plus} from "lucide-react";
import {open} from "@tauri-apps/plugin-dialog";
import {isDesktop, loggedInvoke} from "./api";
import {addLog, redactLog} from "./operationLog";
import {DEFAULT_SETTINGS} from "./workspace";

export function SettingsDialog({settings,onChange,onClose}) {
  const set=(key,value)=>onChange({...settings,[key]:value});
  return <div className="overlay"><section className="settings-dialog" role="dialog" aria-modal="true" aria-label="Settings">
    <header className="merge-header"><div className="merge-icon"><Settings2 size={18}/></div><h2>Settings</h2>
      <button className="icon-btn push-right" title="Close settings" onClick={onClose}><X size={18}/></button></header>
    <div className="settings-body">
      <h3>Appearance</h3>
      <label>Theme <select value={settings.theme} onChange={e=>set("theme",e.target.value)}><option value="dark">Dark</option><option value="light">Light</option></select></label>
      <label>Interface density <select value={settings.density} onChange={e=>set("density",e.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <h3>Workspace</h3>
      <label>Project navigation <select value={settings.projectNavigation} onChange={e=>set("projectNavigation",e.target.value)}><option value="dropdown">Dropdown</option><option value="tabs">Tabs</option></select></label>
      <label>Default diff view <select value={settings.diffMode} onChange={e=>set("diffMode",e.target.value)}><option value="split">Split</option><option value="inline">Inline</option></select></label>
      <label>Refresh interval <select value={settings.refreshSeconds} onChange={e=>set("refreshSeconds",Number(e.target.value))}>
        <option value={0}>Manual only</option><option value={5}>5 seconds</option><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={60}>60 seconds</option></select></label>
      <label>Restore last workspace on startup <input type="checkbox" checked={settings.restoreWorkspace} onChange={e=>set("restoreWorkspace",e.target.checked)}/></label>
      <h3>Git synchronization</h3>
      <label>Enable automatic fetch <input type="checkbox" checked={settings.autoFetch} onChange={e=>set("autoFetch",e.target.checked)}/></label>
      <label>Auto-fetch interval (minutes) <input aria-label="Auto-fetch interval (minutes)" type="number" min="1" max="1440"
        value={settings.autoFetchMinutes} onChange={e=>set("autoFetchMinutes",e.target.value===""?"":Number(e.target.value))}
        onBlur={()=>{if(!Number.isFinite(Number(settings.autoFetchMinutes))||Number(settings.autoFetchMinutes)<1||Number(settings.autoFetchMinutes)>1440)
          set("autoFetchMinutes",5);}}/></label>
      <p className="help-text">Fetches all configured remotes of the active repository while Branchdesk is open.</p>
      <h3>External tools</h3>
      <label>Editor executable <input placeholder="code" value={settings.externalEditor||""} onChange={e=>set("externalEditor",e.target.value)}/></label>
      <label>Editor arguments (JSON) <input value={settings.externalEditorArgs||""} onChange={e=>set("externalEditorArgs",e.target.value)}/></label>
      <p className="help-text">Use {"{file}"}, {"{line}"} and {"{root}"} as argument placeholders.</p>
      <label>Browser executable <input placeholder="System default" value={settings.externalBrowser||""} onChange={e=>set("externalBrowser",e.target.value)}/></label>
      <label>Browser arguments (JSON) <input value={settings.externalBrowserArgs||""} onChange={e=>set("externalBrowserArgs",e.target.value)}/></label>
      <p className="help-text">Use {"{url}"} for the browser URL. Leave the executable empty to use the system browser.</p>
    </div>
    <footer className="merge-footer"><button className="secondary" onClick={()=>onChange(DEFAULT_SETTINGS)}>Restore defaults</button><button className="primary" onClick={onClose}>Done</button></footer>
  </section></div>;
}

export function ConnectDialog({repo,onClose,onOpen,onAddRemote,onError,onLogs,initialTab="clone"}) {
  const [tab,setTab]=useState(initialTab), [url,setUrl]=useState(""), [name,setName]=useState(""), [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [nameEdited,setNameEdited]=useState(false);
  const [remoteName,setRemoteName]=useState("origin");
  async function submit(e) {
    e.preventDefault();
    setError("");
    const fail=e=>{const message=redactLog(e);setError(message||"The operation failed without details.");};
    if(!isDesktop()){fail("Open the desktop app to connect a repository.");return;}
    if(tab==="remote"){
      setBusy(true);try {await onAddRemote(remoteName,url);onClose();}catch(e){fail(e);}finally{setBusy(false);}return;
    }
    setBusy(true);
    try {
      let parent;
      try { parent=await open({directory:true,multiple:false,title:"Select clone destination"}); }
      catch(e){addLog("error","select clone destination",e);throw e;}
      if(!parent)return;
      const path=await loggedInvoke("clone_repository",{url,parent,name},"clone");
      await onOpen(path);onClose();
    } catch(e){fail(e);}finally{setBusy(false);}
  }
  function changeUrl(v) {
    setUrl(v);
    if(!nameEdited) setName(v.trim().split(/[/:]/).pop()?.replace(/\.git$/,"")||"");
  }
  return <div className="overlay"><section className="settings-dialog" role="dialog" aria-modal="true" aria-label="Connect repository">
    <header className="merge-header"><div className="merge-icon"><GitBranch size={18}/></div><h2>Connect repository</h2>
      <button className="icon-btn push-right" title="Close connection" onClick={onClose}><X size={18}/></button></header>
    <div className="connect-tabs"><button className={tab==="clone"?"chosen":""} onClick={()=>{setTab("clone");setError("");}}>Clone</button>
      {!repo.demo&&<button className={tab==="remote"?"chosen":""} onClick={()=>{setTab("remote");setError("");}}>Add remote</button>}
      <button onClick={()=>{onClose();onOpen();}}><FolderOpen size={15}/> Open local</button></div>
    <form onSubmit={submit}>
      <div className="settings-body">
        <label className="field-label">Repository URL<input required placeholder="https://github.com/org/project.git" value={url} onChange={e=>changeUrl(e.target.value)}/></label>
        <label className="field-label">{tab==="clone"?"Folder name":"Remote name"}<input required value={tab==="clone"?name:remoteName} onChange={e=>{if(tab==="clone"){setName(e.target.value);setNameEdited(true);}else setRemoteName(e.target.value);}}/></label>
        <p className="help-text">{tab==="clone"?"Choose a parent folder in the next step. Git handles authentication using your configured credentials.":"Add a Git remote to the current local repository."}</p>
        {error&&<div className="connect-error" role="alert"><pre>{error}</pre><button type="button" className="secondary" onClick={onLogs}>View operation logs</button></div>}
      </div>
      <footer className="merge-footer"><button type="button" className="secondary" onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{tab==="clone"?<Download size={15}/>:<Plus size={15}/>} {busy?"Working…":tab==="clone"?"Choose folder and clone":"Add remote"}</button></footer>
    </form>
  </section></div>;
}
