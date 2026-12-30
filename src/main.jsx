import React, {useEffect,useMemo,useState,useRef,lazy,Suspense} from "react";
import {createRoot} from "react-dom/client";
import { GitBranch, GitCommitHorizontal, GitMerge, Folder, FolderOpen, ChevronDown, ChevronRight, PanelLeftClose, RefreshCw, ArrowDownToLine, ArrowUpFromLine, CloudDownload, History, Layers3, ListFilter, Pencil, FileCode2, FileJson, Plus, Minus, Check, Search, Command, PanelBottom, CircleAlert, X, GitFork, ChevronsUpDown, CircleDot, Terminal, ShieldCheck, Menu, Settings2, RotateCcw, ArrowRight, GitPullRequest, SquarePen } from "lucide-react";
import {open} from "@tauri-apps/plugin-dialog";
import {createDemo,demoContents,demoLog} from "./demo";
import {request,isDesktop} from "./api";
import {diffRows} from "./diff";
import {layoutGraph} from "./graph";
import {DEFAULT_SETTINGS,EMPTY_WORKSPACE,readStored,writeStored,registerProject,saveContext,fetchIntervalMs} from "./workspace";
import {SettingsDialog,ConnectDialog} from "./WorkspaceDialogs";
import RevisionInspector from "./RevisionInspector";
import PartialStaging from "./PartialStaging";
import StashManager from "./StashManager";
import RebaseDialog from "./RebaseDialog";
import WorkspaceToolbar, {NextAction} from "./WorkspaceToolbar";
import RepositoryTools from "./RepositoryTools";
import {demoPatch,demoApply} from "./partial";
const TerminalPanel=lazy(()=>import("./TerminalPanel"));
const MergeEditor=lazy(()=>import("./MergeEditor"));
import "./style.css";

const demoConflict={ours:'export const sessionConfig = {\n  timeout: 3600,\n  secure: true,\n};\n',theirs:'export const sessionConfig = {\n  timeout: 7200,\n  secure: true,\n};\n',current:'export const sessionConfig = {\n<<<<<<< HEAD\n  timeout: 3600,\n=======\n  timeout: 7200,\n>>>>>>> develop\n  secure: true,\n};\n'};
const shortName=p=>p?.split("/").pop()||"";
const folderName=p=>p?.split("/").slice(0,-1).join("/")||"";
function FileIcon({path,size=16}) {
  if(path?.endsWith(".json")) return <FileJson size={size} className="json-icon"/>;
  return <span className={"file-type "+(path?.endsWith(".ts")?"ts":"generic")} style={{fontSize:size-3}}>{path?.endsWith(".ts")?"TS":<FileCode2 size={size}/>}</span>;
}
function Highlight({text=""}) {
  const tokens=text.split(/(\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:import|from|export|class|async|private|constructor|return|if|throw|new|const|true|false|number|string|await|function)\b|\b\d+\b)/g);
  return tokens.map((t,i)=><span key={i} className={/^\/\//.test(t)?"tok-comment":/^["']/.test(t)?"tok-string":/^\d+$/.test(t)?"tok-num":/^(import|from|export|class|async|private|constructor|return|if|throw|new|const|true|false|number|string|await|function)$/.test(t)?"tok-key":""}>{t}</span>);
}
function DiffView({content,mode}) {
  const rows=useMemo(()=>diffRows(content.original,content.modified),[content]);
  if(!rows.length) return <div className="empty-diff">No text changes to display.</div>;
  if(mode==="inline") return <div className="unified">{rows.flatMap((r,i)=>{
    const line=(text,n,kind,key)=> <div className={"unified-line "+kind} key={key}><span className="line-no">{n}</span><span className="sign">{kind==="add"?"+":kind==="remove"?"−":""}</span><code><Highlight text={text}/></code></div>;
    return r.kind==="same"?[line(r.right,r.rn,"same",i+"s")]:[
      ...(r.left!==undefined?[line(r.left,r.ln,"remove",i+"l")]:[]),
      ...(r.right!==undefined?[line(r.right,r.rn,"add",i+"r")]:[])];
  })}</div>;
  const cell=(text,num,kind)=> <div className={"diff-cell "+(text===undefined?"blank":kind)}>
    <span className="line-no">{num??""}</span><code><Highlight text={text??""}/></code></div>;
  return <div className="split-diff">{rows.map((r,i)=><div className="diff-row" key={i}>
    {cell(r.left,r.ln,r.kind==="same"?"same":"remove")}
    {cell(r.right,r.rn,r.kind==="same"?"same":"add")}
  </div>)}</div>;
}
function App() {
  const [settings,setSettings]=useState(()=>({...DEFAULT_SETTINGS,...readStored("branchdesk.settings",{})}));
  const [workspace,setWorkspace]=useState(()=>readStored("branchdesk.workspace",EMPTY_WORKSPACE));
  const [dialog,setDialog]=useState("");
  const activePath=useRef("");
  const autoFetchTask=useRef(null);
  const refreshTask=useRef(null);
  const latest=useRef(null);
  const [fetchStatus,setFetchStatus]=useState(null);
  const [repo,setRepo]=useState(createDemo);
  const [selected,setSelected]=useState("src/services/auth.service.ts");
  const [content,setContent]=useState(demoContents["src/services/auth.service.ts"]);
  const [scope,setScope]=useState("work");
  const [page,setPage]=useState("changes");
  const [mode,setMode]=useState(settings.diffMode);
  const [log,setLog]=useState(demoLog);
  const [logOpen,setLogOpen]=useState(true);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [menu,setMenu]=useState("");
  const [merge,setMerge]=useState(null);
  const [pendingMerge,setPendingMerge]=useState("");
  const [historyAction,setHistoryAction]=useState(null);
  const [rebaseOpen,setRebaseOpen]=useState(false);
  const [terminalVisible,setTerminalVisible]=useState(false),[terminalOpened,setTerminalOpened]=useState(false),[terminalRequest,setTerminalRequest]=useState(0);
  const [amendMessage,setAmendMessage]=useState("");
  const [query,setQuery]=useState("");
  const [palette,setPalette]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [historySelected,setHistorySelected]=useState(0);
  const [compareTarget,setCompareTarget]=useState("");
  const [partial,setPartial]=useState(null);
  const [demoIndex,setDemoIndex]=useState({});
  const [repos,setRepos]=useState(()=>{try{return JSON.parse(localStorage.getItem("branchdesk.repos")||"[]")}catch{return []}});
  latest.current={repo,selected,scope};
  const conflictCount=repo.changes.filter(c=>c.conflict).length;
  const stagedCount=repo.changes.filter(c=>c.index!==" " && c.index!=="?" && !c.conflict).length;
  const changedCount=repo.changes.filter(c=>c.work!==" " || c.index==="?").length;
  const selectedChange=repo.changes.find(c=>c.path===selected);
  const [folderClosed,setFolderClosed]=useState({});
  const context=()=>({selected,scope,page,mode,message,logOpen,folderClosed});
  useEffect(()=>{setTerminalVisible(false);},[repo.path]);
  useEffect(()=>{
    const key=e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.charCodeAt(0)===96&&!repo.demo){
        e.preventDefault();setTerminalOpened(true);
        if(terminalVisible)setTerminalVisible(false);
        else {setTerminalVisible(true);setTerminalRequest(n=>n+1);}
      }
    };
    window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[repo.demo,terminalVisible]);
  useEffect(()=>{writeStored("branchdesk.settings",settings);},[settings]);
  useEffect(()=>{
    const saved=repo.demo?workspace:saveContext(workspace,repo.path,context());
    const timer=setTimeout(()=>writeStored("branchdesk.workspace",saved),250);
    return()=>clearTimeout(timer);
  },[workspace,repo.path,repo.demo,selected,scope,page,mode,message,logOpen,folderClosed]);
  useEffect(()=>{
    if(isDesktop()&&settings.restoreWorkspace&&workspace.activePath)
      openRepo(workspace.activePath,workspace.activeGroup);
  },[]);
  function flash(s){setNotice(s); }
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(""),4500);return()=>clearTimeout(t)},[notice]);
  async function refresh(r=repo) {
    if(r.demo) return;
    if(refreshTask.current?.path===r.path)return refreshTask.current.promise;
    const promise=(async()=>{
      const state=await request(r.path,"status");
      if(activePath.current!==r.path)return;
      const previous=latest.current.repo;
      const next={...state,demo:false};
      const unchanged=JSON.stringify(previous)===JSON.stringify(next);
      if(!unchanged)setRepo(next);
      if(!state.historyKey||state.historyKey!==previous.historyKey) {
        const history=await request(r.path,"log").catch(()=>[]);
        if(activePath.current===r.path)setLog(history);
      }
      const current=latest.current;
      const visible=state.changes.filter(c=>current.scope==="staged"?c.index!==" "&&c.index!=="?"&&!c.conflict:c.work!==" "||c.index==="?"||c.conflict);
      if(!visible.some(c=>c.path===current.selected))setSelected(visible[0]?.path||"");
      else if(unchanged&&!visible.find(c=>c.path===current.selected)?.conflict) {
        // File contents can change while the Git status remains the same.
        const {selected:file,scope:tab}=current;
        const c=await request(r.path,"content",file,tab==="staged"?"staged":"work");
        if(activePath.current===r.path&&latest.current.selected===file&&latest.current.scope===tab)
          setContent(old=>old.original===c.original&&old.modified===c.modified?old:c);
      }
      return state;
    })();
    refreshTask.current={path:r.path,promise};
    try{return await promise;}finally{if(refreshTask.current?.promise===promise)refreshTask.current=null;}
  }
  async function openRepo(path,groupId) {
    setMenu(""); if(!path)return;
    try {
      const state=await request(path,"open");
      const saved=repo.demo?workspace:saveContext(workspace,repo.path,context());
      const registered=registerProject(saved,state);
      if(groupId&&registered.groups.some(g=>g.id===groupId&&g.projects.some(p=>p.path===state.path)))registered.activeGroup=groupId;
      const ctx=registered.groups.flatMap(g=>g.projects).find(p=>p.path===state.path)?.context||{};
      activePath.current=state.path;
      setWorkspace(registered);setRepo({...state,demo:false});setSelected(ctx.selected||state.changes[0]?.path||"");
      setScope(ctx.scope||"work");setPage(ctx.page||"changes");setMode(ctx.mode||settings.diffMode);
      setMessage(ctx.message||"");setLogOpen(ctx.logOpen??true);setFolderClosed(ctx.folderClosed||{});
      const history=await request(state.path,"log").catch(()=>[]);
      if(activePath.current===state.path)setLog(history);
      const next=[state.path,...repos.filter(p=>p!==state.path)];setRepos(next);localStorage.setItem("branchdesk.repos",JSON.stringify(next));
      flash("Repository opened");
    } catch(e){flash(String(e))}
  }
  function showDemo() {
    if(!repo.demo)setWorkspace(w=>({...saveContext(w,repo.path,context()),activeGroup:"",activePath:""}));
    activePath.current="";setRepo(createDemo());setDemoIndex({});setLog(demoLog);setSelected("src/services/auth.service.ts");
    setScope("work");setPage("changes");setMessage("");setMode(settings.diffMode);setFolderClosed({});
  }
  async function addRemote(name,url) {
    await request(repo.path,"remote_add",name,url);
    await openRepo(repo.path);
  }
  async function chooseRepo() {
    setMenu("");
    if(!isDesktop()){flash("Open the desktop app to select a local repository.");return;}
    const path=await open({directory:true,multiple:false});if(path) await openRepo(path);
  }
  async function operation(action,arg="") {
    if(busy)return;
    setBusy(true);setMenu("");
    try {
      if(repo.demo) {
        if(action==="stage_all" || action==="unstage_all") {
          const stage=action==="stage_all";
          setRepo(r=>({...r,changes:r.changes.map(c=>c.conflict?c:stage
            ? {...c,index:c.work==="?"?"A":c.work!==" "?c.work:c.index,work:" "}
            : {...c,index:" ",work:c.work!==" "?c.work:c.index==="A"?"?":"M"})}));
          setScope(stage?"staged":"work");
        } else if(action==="stage" || action==="unstage") {
          setRepo(r=>({...r,changes:r.changes.map(c=>c.path===arg?{...c,index:action==="stage"?(c.work==="?"?"A":c.work):" ",work:action==="stage"?" ":c.index==="A"?"?":"M"}:c)}));
          setScope(action==="stage"?"staged":"work");
        } else if(action==="commit") {
          if(!arg.trim()||!stagedCount) throw Error("Stage changes and enter a commit message first.");
          setRepo(r=>({...r,changes:r.changes.filter(c=>c.index===" "||c.conflict)}));
          setLog(l=>[{hash:Math.random().toString(16).slice(2,9),subject:arg,author:"You",date:"Today"},...l]);setMessage("");
        } else if(action==="switch" || action==="branch") {
          setRepo(r=>({...r,branch:arg,branches:[arg,...r.branches.filter(b=>b!==arg)]}));
        } else {flash("Demo operation completed");return;}
      } else {
        await request(repo.path,action,arg);
        const state=await refresh();
        if(state&&(action==="stage_all"||action==="unstage_all")){
          const stage=action==="stage_all";setScope(stage?"staged":"work");
          setSelected(state.changes.find(c=>stage?c.index!==" "&&c.index!=="?"&&!c.conflict:c.work!==" "||c.index==="?")?.path||"");
        }
        if(action==="commit")setMessage("");
      }
      flash(action==="commit"?"Commit created":action==="stage"?"File staged":action==="unstage"?"File unstaged":"Operation completed");
    } catch(e){if(!repo.demo)await refresh().catch(()=>{});flash(String(e))} finally {setBusy(false)}
  }
  useEffect(()=>{
    let live=true;
    if(!selected || !selectedChange){setContent({original:"",modified:""});return;}
    if(repo.demo){
      const source=demoContents[selected]||{original:"",modified:""};
      const index=demoIndex[selected]??(selectedChange.index!==" "&&selectedChange.index!=="?"?source.modified:source.original);
      setContent(scope==="staged"?{original:source.original,modified:index}:{original:index,modified:source.modified});return;
    }
    request(repo.path,"content",selected,scope==="staged"?"staged":"work").then(c=>{if(live)setContent(c)}).catch(e=>{if(live)flash(String(e))});
    return()=>{live=false};
  },[selected,scope,repo,demoIndex]);
  useEffect(()=>{
    const key=e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setPalette(p=>!p);setQuery("");}
      if(e.key==="Escape"){setMenu("");setPalette(false);}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="r"){e.preventDefault();refresh().catch(e=>flash(String(e)));}
    };window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[repo,selected]);
  useEffect(()=>{
    if(repo.demo)return;
    if(!settings.refreshSeconds)return;
    const timer=setInterval(()=>{if(!document.hidden&&!busy&&!merge)refresh().catch(()=>{});},settings.refreshSeconds*1000);
    return()=>clearInterval(timer);
  },[repo.path,repo.demo,selected,busy,merge,settings.refreshSeconds]);
  autoFetchTask.current=async()=>{
    const current=repo;
    if(current.demo||busy||merge||!current.remotes.length)return;
    setBusy(true);
    try {
      await request(current.path,"fetch");
      if(activePath.current===current.path){await refresh(current);setFetchStatus({path:current.path,time:Date.now()});}
    } catch(e) {
      if(activePath.current===current.path)setFetchStatus({path:current.path,error:String(e),time:Date.now()});
    } finally {setBusy(false);}
  };
  const fetchMs=fetchIntervalMs(settings);
  useEffect(()=>{
    if(!fetchMs||repo.demo||!repo.remotes.length||busy||merge)return;
    const timer=setTimeout(()=>autoFetchTask.current?.(),fetchMs);
    return()=>clearTimeout(timer);
  },[fetchMs,repo.path,repo.demo,repo.remotes.length,busy,merge]);
  async function openMerge(path) {
    setSelected(path);
    try {const data=repo.demo?demoConflict:await request(repo.path,"conflict",path);setMerge({path,data});}
    catch(e){flash(String(e))}
  }
  async function saveMerge(result) {
    setBusy(true);
    try {
      if(repo.demo) setRepo(r=>({...r,changes:r.changes.map(c=>c.path===merge.path?{...c,index:"M",work:" ",conflict:false}:c)}));
      else {await request(repo.path,"resolve",merge.path,JSON.stringify({expected:merge.data.current,snapshot:merge.data.snapshot,...(typeof result==="string"?{result}:result)}));await refresh();}
      setMerge(null);flash("Conflict resolved and staged");
    }catch(e){flash(String(e))}finally{setBusy(false)}
  }
  async function openPartial() {
    try {
      const staged=scope==="staged";
      const patch=repo.demo?demoPatch(staged?content.modified:content.original,staged?content.original:content.modified):
        (await request(repo.path,"partial_diff",selected,staged?"staged":"work")).patch;
      if(!patch.includes("@@ ")){flash("No selectable text hunks.");return;}
      setPartial({file:selected,patch,staged});
    }catch(e){flash(String(e));}
  }
  async function applyPartial(lines) {
    setBusy(true);
    try {
      if(repo.demo){
        const index=demoApply(partial.patch,lines);
        setDemoIndex(d=>({...d,[partial.file]:index}));
        const source=demoContents[partial.file];
        setRepo(r=>({...r,changes:r.changes.map(c=>c.path===partial.file?
          {...c,index:index===source.original?" ":"M",work:index===source.modified?" ":"M"}:c)
          .filter(c=>c.index!==" "||c.work!==" ")}));
      }else {
        await request(repo.path,"partial_apply",partial.file,JSON.stringify({staged:partial.staged,expected:partial.patch,lines}));
        await refresh();
      }
      setPartial(null);flash("Selected lines updated");
    }catch(e){flash(String(e));}finally{setBusy(false);}
  }
  function toggleMenu(n){setMenu(m=>m===n?"":n)}
  function confirmHistory(action,arg="") {setAmendMessage("");setHistoryAction({action,arg});}
  const groups=useMemo(()=>{
    const out={};repo.changes.forEach(c=>{
      const staged=c.index!==" "&&c.index!=="?"&&!c.conflict;
      if(scope==="staged"&&!staged)return;
      if(scope==="work"&&c.index!=="?"&&c.work===" "&&!c.conflict)return;
      const dir=folderName(c.path)||"Root";(out[dir]??=[]).push(c);
    });return Object.entries(out);
  },[repo,scope]);
  function selectScope(s){setScope(s);setPage("changes");const c=repo.changes.find(c=>s==="staged"?c.index!==" "&&c.index!=="?"&&!c.conflict:c.work!==" "||c.index==="?"||c.conflict);setSelected(c?.path||"");}
  function workspaceAction(id) {
    if(id==="terminal"){setTerminalOpened(true);setTerminalVisible(true);setTerminalRequest(n=>n+1);}
    else if(id==="commit"){
      setPage("changes");
      if(stagedCount)selectScope("staged");
      requestAnimationFrame(()=>document.getElementById("commit-msg")?.focus());
    } else if(["changes","branches","history","stashes","tools"].includes(id)){
      setPage(id);
    } else if(id==="resolve"){
      const file=repo.changes.find(c=>c.conflict);
      if(file)openMerge(file.path);
    } else if(id==="open")chooseRepo();
    else if(id==="refresh")refresh().then(()=>flash("Workspace refreshed")).catch(e=>flash(String(e)));
    else if(id==="settings")setDialog("settings");
    else if(id==="help"){setQuery("");setPalette(true);}
    else if(["fetch","pull","push","stage_all","unstage_all"].includes(id))operation(id);
  }
  const actions=[
    ["Open repository",chooseRepo],["Refresh repository",()=>refresh().catch(e=>flash(String(e)))],
    ["Commit changes",()=>workspaceAction("commit")],["Manage branches",()=>workspaceAction("branches")],
    ["Manage stashes",()=>workspaceAction("stashes")],["Repository tools",()=>workspaceAction("tools")],
    ["View local changes",()=>{setPage("changes");setPalette(false)}],["View history",()=>{setPage("history");setPalette(false)}],
    ["Stage all changes",()=>{if(!busy&&changedCount&&!conflictCount)operation("stage_all");}],["Unstage all",()=>{if(!busy&&stagedCount&&!conflictCount)operation("unstage_all");}],
    ["Settings",()=>setDialog("settings")],["Connect repository",()=>setDialog("connect")],
    ["Fetch all remotes",()=>operation("fetch")],["Push",()=>operation("push")],["Pull",()=>operation("pull")]
  ];
  const activeGroup=workspace.groups.find(g=>g.id===workspace.activeGroup);
  return <div className={"app-shell density-"+settings.density} data-theme={settings.theme} onClick={()=>{if(menu)setMenu("")}}>
    <header className="titlebar">
      <div className="brand"><div className="brand-mark"><GitFork size={21}/></div><strong>Branchdesk</strong><span className="version">0.1</span></div>
      <div className="title-center"><span className="title-dot"/> Git workspace</div>
      <button className="search-trigger" onClick={()=>{setPalette(true);setQuery("")}}><Search size={16}/> <span>Search actions</span><kbd>Ctrl K</kbd></button>
      <button className="icon-btn" title="Settings" onClick={()=>setDialog("settings")}><Settings2 size={18}/></button>
    </header>
    <WorkspaceToolbar repo={repo} busy={busy} stagedCount={stagedCount} changedCount={changedCount}
      conflictCount={conflictCount} onAction={workspaceAction}/>
    <div className="remote-tabs" aria-label="Remote workspaces">
      <span className="remote-caption">REMOTES</span>
      <button className={repo.demo?"remote-tab active":"remote-tab"} onClick={showDemo}><GitFork size={15}/> Example</button>
      {workspace.groups.map(g=><button key={g.id} className={!repo.demo&&workspace.activeGroup===g.id?"remote-tab active":"remote-tab"}
        onClick={()=>{if(!repo.demo&&workspace.activeGroup===g.id)return;const p=g.projects.find(p=>p.path===workspace.activePath)||g.projects[0];if(p)openRepo(p.path,g.id);}}>
        <GitFork size={15}/> {g.label}<span>{g.projects.length}</span></button>)}
      <button className="icon-btn" title="Connect repository" onClick={()=>setDialog("connect")}><Plus size={16}/></button>
    </div>
    <div className="body-layout">
      <aside className={"sidebar "+(collapsed?"collapsed":"")}>
        <div className="side-heading"><span>WORKSPACE</span><button className="icon-btn" title="Collapse sidebar" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={16}/></button></div>
        <div className="repo-wrap" onClick={e=>e.stopPropagation()}>
          <button className="repo-picker" onClick={()=>toggleMenu("repo")}><div className="repo-icon"><Folder size={19}/></div><span className="repo-text"><b>{repo.name}</b><small>{repo.demo?"Example repository":"Local repository"}</small></span><ChevronsUpDown size={15}/></button>
          {menu==="repo"&&<div className="dropdown repo-dropdown"><button onClick={chooseRepo}><FolderOpen size={15}/> Open repository…</button>
            {repos.map(p=><button key={p} onClick={()=>openRepo(p)}><Folder size={15}/> {p.split(/[\\/]/).pop()}</button>)}
            <button onClick={showDemo}>Example repository</button></div>}
        </div>
        {!repo.demo&&activeGroup&&<div className="side-section project-section"><div className="section-label">PROJECTS
          <button className="icon-btn" title="Connect another project" onClick={()=>setDialog("connect")}><Plus size={15}/></button></div>
          {activeGroup.projects.map(p=><button key={p.path} className={"branch-item "+(p.path===repo.path?"active-branch":"")} onClick={()=>{if(p.path!==repo.path)openRepo(p.path,activeGroup.id);}}>
            <Folder size={15}/><span>{p.name}</span>{p.path===repo.path&&<span className="branch-indicator"/>}</button>)}
        </div>}
        <div className="side-section"><div className="section-label">NAVIGATION</div>
          <button className={"nav-item "+(page==="changes"?"current":"")} onClick={()=>setPage("changes")}><Layers3 size={17}/> <span>Local changes</span><em>{repo.changes.length}</em></button>
          <button className={"nav-item "+(page==="history"?"current":"")} onClick={()=>setPage("history")}><History size={17}/> <span>Git log</span></button>
          <button className={"nav-item "+(page==="branches"?"current":"")} onClick={()=>setPage("branches")}><GitBranch size={17}/> <span>Branches</span></button>
          <button className={"nav-item "+(page==="stashes"?"current":"")} onClick={()=>setPage("stashes")}><Layers3 size={17}/> <span>Stashes</span></button>
          <button className={"nav-item "+(page==="tools"?"current":"")} onClick={()=>setPage("tools")}><GitFork size={17}/> <span>Repository tools</span></button>
        </div>
        <div className="side-section branch-section"><div className="section-label">LOCAL BRANCHES <button className="icon-btn" title="Create branch" onClick={()=>{setPage("branches");setMenu("newbranch")}}><Plus size={15}/></button></div>
          {repo.branches.map(b=><button key={b} className={"branch-item "+(b===repo.branch?"active-branch":"")} onClick={()=>{setPage("branches");}}><GitBranch size={15}/><span>{b}</span>{b===repo.branch&&<span className="branch-indicator"/>}</button>)}
        </div>
        <div className="side-bottom"><div className="side-status"><span className="online-dot"/> {repo.demo?"Demo workspace":"Git connected"}</div><button className="icon-btn" title="Open repository" onClick={chooseRepo}><FolderOpen size={17}/></button></div>
      </aside>
      {collapsed&&<button className="expand-side icon-btn" onClick={()=>setCollapsed(false)}><Menu size={18}/></button>}
      <main className="main-area">
        <div className="workspace-bar"><div className="breadcrumb"><Folder size={15}/><span>{repo.name}</span><ChevronRight size={14}/><b>{page==="changes"?"Local changes":page==="history"?"Git log":page==="compare"?"Compare branches":"Branches"}</b></div>
        </div>
        {repo.inProgress&&<div className="operation-banner"><CircleAlert size={16}/> {repo.inProgress} in progress
          <button className="secondary" onClick={()=>confirmHistory("continue")}>Continue</button>
          <button className="secondary" onClick={()=>confirmHistory("abort")}>Abort</button></div>}
        {page==="changes"?<>
          <div className="page-heading"><div><div className="eyebrow"><span className="purple-line"/> WORKING TREE</div><h1>Local changes</h1><p>Review and prepare changes for your next commit.</p></div>
            <div className="heading-stats"><span className="stat"><span className="stat-dot"/> {repo.changes.length} changed files</span>
            {conflictCount>0&&<button className="stat conflict-stat" onClick={()=>openMerge(repo.changes.find(c=>c.conflict).path)}><CircleAlert size={14}/> {conflictCount} conflict{conflictCount!==1?"s":""}</button>}</div>
          </div>
          <NextAction conflicts={conflictCount} staged={stagedCount} changed={changedCount} onAction={workspaceAction}/>
          <div className="changes-workspace">
            <section className="files-panel">
              <div className="panel-title"><span>Changes</span><span className="count">{repo.changes.length}</span></div>
              <div className="scope-tabs"><button className={scope==="work"?"chosen":""} onClick={()=>selectScope("work")}>Unstaged <b>{changedCount}</b></button><button className={scope==="staged"?"chosen":""} onClick={()=>selectScope("staged")}>Staged <b>{stagedCount}</b></button></div>
              <div className="file-list">{groups.length===0&&<div className="empty-list">No {scope} changes</div>}
                {groups.map(([dir,files])=><div key={dir}><button className="folder-row" onClick={()=>setFolderClosed(f=>({...f,[dir]:!f[dir]}))}>
                  {folderClosed[dir]?<ChevronRight size={14}/>:<ChevronDown size={14}/>}<Folder size={15}/><span>{dir}</span></button>
                  {!folderClosed[dir]&&files.map(c=><div key={c.path} className={"file-row "+(selected===c.path?"selected ":"")+(c.conflict?"conflicted":"")} onClick={()=>{setSelected(c.path);setScope(scope)}}>
                    <FileIcon path={c.path}/><span className="file-name">{shortName(c.path)}</span>
                    {c.conflict?<button className="pencil-btn" title="Edit and resolve conflict" onClick={e=>{e.stopPropagation();openMerge(c.path)}}><Pencil size={15}/></button>:
                    <><span className={"file-status "+((c.work==="?"||c.index==="A")?"added":"")}>{c.work==="?"?"A":c.work!==" "?c.work:c.index}</span>
                    <button className="row-action" title={scope==="staged"?"Unstage file":"Stage file"} onClick={e=>{e.stopPropagation();operation(scope==="staged"?"unstage":"stage",c.path)}}>{scope==="staged"?<Minus size={14}/>:<Plus size={14}/>}</button></>}
                  </div>)}</div>)}
              </div>
              <div className="commit-box"><label htmlFor="commit-msg"><GitCommitHorizontal size={15}/> Commit message</label>
                <textarea id="commit-msg" placeholder="Describe your changes…" value={message} onChange={e=>setMessage(e.target.value)}/>
                <button className="primary commit-btn" disabled={busy||!message.trim()||!stagedCount||conflictCount>0} onClick={()=>operation("commit",message)}><Check size={16}/> Commit {stagedCount?stagedCount+" file"+(stagedCount===1?"":"s"):""}</button>
                {!!log.length&&<div className="commit-extras"><button onClick={()=>confirmHistory("undo")}>Undo last</button><button onClick={()=>confirmHistory("amend")}>Amend</button></div>}
              </div>
            </section>
            <section className="diff-panel">
              <div className="diff-head"><div className="diff-file"><FileIcon path={selected} size={19}/><b>{shortName(selected)||"Diff viewer"}</b></div>
                <div className="diff-controls"><button className={mode==="split"?"on":""} onClick={()=>setMode("split")}>Split</button><button className={mode==="inline"?"on":""} onClick={()=>setMode("inline")}>Inline</button></div></div>
              <div className="diff-path"><span>{folderName(selected)||repo.name}</span><ChevronRight size={12}/><span>{shortName(selected)}</span>
                {selectedChange&&!selectedChange.conflict&&(scope==="staged"?selectedChange.index==="M":selectedChange.work==="M")&&
                  <button className="diff-stage" onClick={openPartial}><SquarePen size={13}/> Select lines</button>}
                {selectedChange&&!selectedChange.conflict&&<button className="diff-stage" onClick={()=>operation(scope==="staged"?"unstage":"stage",selected)}>{scope==="staged"?<Minus size={13}/>:<Plus size={13}/>} {scope==="staged"?"Unstage":"Stage"}</button>}
              </div>
              {selectedChange?.conflict?<div className="conflict-preview"><CircleAlert size={25}/><h3>Merge conflict</h3><p>This file needs manual resolution.</p><button className="primary" onClick={()=>openMerge(selected)}><Pencil size={15}/> Open merge editor</button></div>:
              <div className="diff-scroll">{mode==="split"&&<div className="diff-labels"><span> {scope==="staged"?"HEAD":"Index"} <small>Original</small></span><span>{scope==="staged"?"Index":"Working tree"} <small>Modified</small></span></div>}
                <DiffView content={content} mode={mode}/></div>}
            </section>
          </div>
        </>:page==="tools"?<RepositoryTools repo={repo} onOpen={openRepo} onChanged={()=>refresh()}/>:page==="stashes"?<StashManager repo={repo} onChanged={()=>refresh()}/>:page==="history"?<section className="full-page"><div className="eyebrow"><span className="purple-line"/> REPOSITORY</div><h1>Git log</h1><p>Commit history for {repo.name}</p><LogTable log={log} selected={historySelected} onSelect={setHistorySelected}/>
          <RevisionInspector repo={repo} target={log[historySelected]?.hash||""} onAction={confirmHistory} renderDiff={c=><DiffView content={c} mode="split"/>}/></section>:
        page==="compare"?<section className="full-page"><div className="eyebrow"><span className="purple-line"/> REFERENCES</div><h1>Compare branches</h1><p>{repo.branch} → {compareTarget}</p>
          <button className="secondary back-branches" onClick={()=>setPage("branches")}>Back to branches</button>
          <RevisionInspector repo={repo} base={repo.branch} target={compareTarget} renderDiff={c=><DiffView content={c} mode="split"/>}/></section>:
        <section className="full-page"><div className="eyebrow"><span className="purple-line"/> REFERENCES</div><h1>Branches</h1><p>Manage local branches in this repository.</p>
          <button className="secondary back-branches" disabled={repo.demo||busy||!!repo.inProgress} onClick={()=>setRebaseOpen(true)}>Interactive rebase</button>
          <form className="branch-form" onSubmit={e=>{e.preventDefault();const n=new FormData(e.currentTarget).get("branch");if(n)operation("branch",n);e.currentTarget.reset();}}>
            <input name="branch" placeholder="New branch name" required/><button className="primary"><Plus size={15}/> Create branch</button></form>
          {repo.branches.map(b=><div className="branch-card" key={b}><GitBranch size={17}/><b>{b}</b>{b===repo.branch?<span className="stat">Current</span>:<div className="branch-actions"><button className="secondary" onClick={()=>{setCompareTarget(b);setPage("compare");}}>Compare</button><button className="secondary" onClick={()=>setPendingMerge(b)}><GitMerge size={14}/> Merge into current</button><button className="secondary" onClick={()=>operation("switch",b)}>Checkout</button></div>}</div>)}
        </section>}
        {terminalOpened&&<Suspense fallback={<div>Loading terminal…</div>}><TerminalPanel repo={repo} visible={terminalVisible} openRequest={terminalRequest} onHide={()=>setTerminalVisible(false)}/></Suspense>}
        <section className={"history-panel "+(!logOpen?"closed":"")}>
          <div className="history-head"><button className="history-toggle" onClick={()=>setLogOpen(!logOpen)}><GitCommitHorizontal size={17}/> Git log {logOpen?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>
            <span className="history-meta">Recent commits</span><button className="icon-btn push-right" title="Open full log" onClick={()=>setPage("history")}><ArrowRight size={16}/></button></div>
          {logOpen&&<LogTable log={log.slice(0,5)} selected={historySelected} onSelect={i=>{setHistorySelected(i);setPage("history");}}/>}
        </section>
      </main>
    </div>
    <footer className="statusbar"><span><GitBranch size={14}/> {repo.branch||"Detached HEAD"}</span><span className="status-sep"/><span><ArrowUpFromLine size={13}/> {repo.aheadBehind?.split(/\s+/)[0]||0} ahead</span><span><ArrowDownToLine size={13}/> {repo.aheadBehind?.split(/\s+/)[1]||0} behind</span>
      {fetchMs>0&&!repo.demo&&<span title={fetchStatus?.path===repo.path?(fetchStatus.error||new Date(fetchStatus.time).toLocaleString()):"Automatic fetch enabled"}><CloudDownload size={13}/> {fetchStatus?.path===repo.path&&fetchStatus.error?"Auto-fetch failed":"Auto-fetch on"}</span>}
      <span className="push-right"><ShieldCheck size={14}/> {repo.demo?"Demo mode":"Local Git"}</span></footer>
    {pendingMerge&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Merge branch</h2><p>Merge <b>{pendingMerge}</b> into <b>{repo.branch}</b>? Git may create a merge commit or report conflicts.</p><div><button className="secondary" onClick={()=>setPendingMerge("")}>Cancel</button><button className="primary" onClick={()=>{const b=pendingMerge;setPendingMerge("");if(repo.demo){flash("Merge is available in a local repository.");return;}operation("merge",b).then(()=>setPage("changes"));}}><GitMerge size={15}/> Merge</button></div></section></div>}
    {rebaseOpen&&<RebaseDialog repo={repo} onClose={()=>setRebaseOpen(false)} onChanged={async()=>{await refresh();setPage("changes");}}/>}
    {historyAction&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-label="Confirm history operation">
      <h2>Confirm {historyAction.action.replace("_"," ")}</h2>
      <p>{historyAction.action==="abort"?"Abort the current Git operation? Resolution edits may be discarded.":historyAction.action==="undo"?"Move HEAD back one commit and keep its changes staged. Remote-tracking commits are protected.":historyAction.action==="amend"?"Replace the last commit with the staged changes and a new message. Remote-tracking commits are protected.":"Git will apply this operation to the current branch. Conflicts may require resolution."}</p>
      {historyAction.action==="amend"&&<input placeholder="New commit message" value={amendMessage} onChange={e=>setAmendMessage(e.target.value)}/>}
      <div><button className="secondary" onClick={()=>setHistoryAction(null)}>Cancel</button>
        <button className="primary" disabled={historyAction.action==="amend"&&!amendMessage.trim()} onClick={()=>{
          const a=historyAction;setHistoryAction(null);operation(a.action,a.action==="amend"?amendMessage:a.arg).then(()=>setPage("changes"));
        }}>Confirm</button></div>
    </section></div>}
    {notice&&<div className="toast" role="status">{notice}<button className="icon-btn" onClick={()=>setNotice("")}><X size={15}/></button></div>}
    {dialog==="settings"&&<SettingsDialog settings={settings} onChange={setSettings} onClose={()=>setDialog("")}/>}
    {dialog==="connect"&&<ConnectDialog repo={repo} onClose={()=>setDialog("")} onOpen={p=>p?openRepo(p):chooseRepo()} onAddRemote={addRemote} onError={flash}/>}
    {merge&&<Suspense fallback={<div className="overlay">Loading merge editor…</div>}><MergeEditor key={merge.path} file={merge.path} data={merge.data} busy={busy} conflictCount={conflictCount} onNext={()=>{const files=repo.changes.filter(c=>c.conflict);const i=files.findIndex(c=>c.path===merge.path);openMerge(files[(i+1)%files.length].path);}} onClose={()=>setMerge(null)} onSave={saveMerge}/></Suspense>}
    {partial&&<PartialStaging {...partial} busy={busy} onClose={()=>setPartial(null)} onApply={applyPartial}/>}
    {palette&&<div className="palette-overlay" onMouseDown={()=>setPalette(false)}><div className="palette" onMouseDown={e=>e.stopPropagation()}>
      <div><Search size={18}/><input autoFocus placeholder="Search actions…" value={query} onChange={e=>setQuery(e.target.value)}/><kbd>Esc</kbd></div>
      {actions.filter(([n])=>n.toLowerCase().includes(query.toLowerCase())).map(([n,fn])=><button key={n} onClick={()=>{setPalette(false);fn()}}>{n}<ArrowRight size={14}/></button>)}</div></div>}
  </div>;
}
function LogTable({log,selected,onSelect}) {
  const graph=useMemo(()=>layoutGraph(log),[log]);
  const colors=["#ad91ff","#58bdb1","#df9c6a","#7baef4","#e78ba9"];
  return <div className="log-table">{log.length===0&&<div className="empty-list">No commits yet</div>}
    {log.map((c,i)=>{
      const g=graph[i], width=Math.max(35,g.width*13+12);
      return <button key={c.hash+i} className={"log-row "+(selected===i?"log-selected":"")} onClick={()=>onSelect(i)}>
        <span className="graph" style={{width}}><svg width={width} height="28">
          {g.edges.map((e,k)=><path key={k} d={`M${12+e.from*13} 0 C${12+e.from*13} 14 ${12+e.to*13} 14 ${12+e.to*13} 28`} fill="none" stroke={colors[e.color%colors.length]} strokeWidth="2"/>)}
          <circle cx={12+g.lane*13} cy="14" r="4.5" fill={colors[g.lane%colors.length]} stroke="#25232e" strokeWidth="2"/>
        </svg></span>
        <span className="log-subject">{c.subject}</span><span className="log-author">{c.author}</span><span className="log-date">{c.date}</span><code>{c.hash.slice(0,7)}</code>
      </button>;
    })}</div>;
}
createRoot(document.getElementById("root")).render(<App/>);
