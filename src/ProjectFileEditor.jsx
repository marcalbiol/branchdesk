import React,{useEffect,useMemo,useRef,useState} from "react";
import {Save,Undo2,Redo2,RotateCcw,FileText,Search,Replace,Clipboard,ExternalLink} from "lucide-react";
import {openEditor} from "./externalTools";
import CodeEditor from "./CodeEditor";
import {request} from "./api";
import {isPackageFile,scriptGutter} from "./packageScripts";

export function fileLanguage(path) {
  const name=path.split("/").pop().toLowerCase(),ext=name.split(".").pop();
  return ({ts:"typescript",tsx:"typescript",js:"javascript",jsx:"javascript",mjs:"javascript",cjs:"javascript",
    json:"javascript",jsonc:"javascript",css:"css",scss:"css",html:"html",htm:"html",py:"python",
    rs:"rust",md:"markdown",yml:"yaml",yaml:"yaml",sql:"sql",sh:"shell",bash:"shell",java:"java",xml:"xml",
    toml:"ini",ini:"ini"})[ext]||"plaintext";
}

export default function ProjectFileEditor({repo,file,initial,draft,theme,onDraft,onSaved,onReload,onPackageOpen,onRunScript,runningScripts,showHidden=false,sensitiveConfirmed=false,location,onPosition,onCompare,settings}) {
  const [original,setOriginal]=useState(draft?.original??initial);
  const [text,setText]=useState(draft?.text??initial);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [history,setHistory]=useState({undo:false,redo:false});
  const editor=useRef(null), dirty=text!==original;
  const packageFile=isPackageFile(file),opened=useRef(onPackageOpen);opened.current=onPackageOpen;
  const scripts=useMemo(()=>packageFile?scriptGutter(text).map(s=>({...s,running:runningScripts?.includes(s.name)})):undefined,[packageFile,text,runningScripts]);
  useEffect(()=>{if(packageFile&&!repo.demo)opened.current?.(file);},[packageFile,repo.path,file,original]);
  const conflicted=repo.changes?.some(c=>c.path===file&&c.conflict);
  function change(value) {
    setText(value);setError("");onDraft(value===original?null:{original,text:value});
  }
  async function save() {
    if(!dirty||busy||conflicted||repo.loadingStatus)return;
    setBusy(true);setError("");
    try {
      if(repo.demo)onSaved(text);
      else {await request(repo.path,"project_file_save",file,JSON.stringify({original,text,showHidden,sensitiveConfirmed}));onSaved(text);}
      setOriginal(text);onDraft(null);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function reload() {
    if(dirty&&!window.confirm("Discard your unsaved changes and reload this file?"))return;
    onDraft(null);onReload();
  }
  return <>
    <header className="file-editor-header"><FileText size={15}/><span>{file}{dirty&&<b className="unsaved-dot" title="Unsaved changes"/>}</span>
      <div className="file-editor-actions">
        {!repo.demo&&!sensitiveConfirmed&&<button className="icon-btn" title="Open in external editor" aria-label="Open in external editor"
          onClick={async()=>{try{if(dirty&&!window.confirm("Open the saved file on disk? Unsaved edits stay here."))return;
            await openEditor(repo.path,file,editor.current?.position()?.lineNumber,settings);}catch(e){setError(String(e.message||e));}}}><ExternalLink size={16}/></button>}
        {!sensitiveConfirmed&&<button className="icon-btn" title="Compare selection or file with clipboard"
          aria-label="Compare selection or file with clipboard" onClick={()=>{
            const selection=editor.current?.selectionText();
            onCompare({path:file,kind:"clipboard",selection:selection||undefined});
          }}><Clipboard size={16}/></button>}
        <button className="icon-btn" title="Find in file (Ctrl+F)" aria-label="Find in file" onClick={()=>editor.current?.find()}><Search size={16}/></button>
        <button className="icon-btn" title="Replace in file (Ctrl+H)" aria-label="Replace in file" disabled={busy||conflicted} onClick={()=>editor.current?.replace()}><Replace size={16}/></button>
        <button className="icon-btn" title="Undo" aria-label="Undo" disabled={busy||!history.undo} onClick={()=>editor.current?.undo()}><Undo2 size={16}/></button>
        <button className="icon-btn" title="Redo" aria-label="Redo" disabled={busy||!history.redo} onClick={()=>editor.current?.redo()}><Redo2 size={16}/></button>
        <button className="icon-btn" title="Reload from disk" aria-label="Reload from disk" disabled={busy} onClick={reload}><RotateCcw size={15}/></button>
        <button className="secondary" disabled={!dirty||busy||conflicted||repo.loadingStatus} onClick={save}><Save size={15}/> Save</button>
      </div>
    </header>
    {conflicted&&<p role="alert">Resolve the Git conflict before saving this file.</p>}
    {error&&<p role="alert">{error}</p>}
    <CodeEditor key={file} viewKey={JSON.stringify([repo.path,file])} value={text} onChange={change} onSave={save} onHistoryChange={setHistory} editorRef={editor} theme={theme}
      revealLocation={location}
      onPosition={onPosition}
      language={fileLanguage(file)} readOnly={busy||conflicted||repo.loadingStatus} runScripts={packageFile&&!repo.demo?scripts:undefined}
      onRunScript={name=>{if((dirty||conflicted)&&!runningScripts?.includes(name)){setError("Save or reload this file before running a script.");return;}onRunScript?.(file,name);}}/>
  </>;
}
