import React, {useEffect,useMemo,useState,useRef,useSyncExternalStore,lazy,Suspense} from "react";
import {createRoot} from "react-dom/client";
import { GitBranch, GitCommitHorizontal, GitMerge, Folder, FolderOpen, ChevronDown, ChevronLeft, ChevronRight, PanelLeftClose, RefreshCw, ArrowDownToLine, ArrowUpFromLine, CloudDownload, History, Layers3, LayoutGrid, ListFilter, Pencil, Plus, Minus, Check, Search, Command, PanelBottom, CircleAlert, X, GitFork, ChevronsUpDown, CircleDot, Terminal, ShieldCheck, Menu, Settings2, RotateCcw, ArrowRight, GitPullRequest, SquarePen,Tag,Cloud,House } from "lucide-react";
import {open} from "@tauri-apps/plugin-dialog";
import {invoke} from "@tauri-apps/api/core";
import {createDemo,demoContents,demoLog} from "./demo";
import {request,isDesktop,cancelReads,subscribeTasks,getTasks} from "./api";
import {getSyncStatus,syncLabel} from "./syncStatus";
import useRepoWatch from "./useRepoWatch";
import {previewDiffRows,MAX_PREVIEW_LINES,exceedsLineLimit} from "./diff";
import {foldDiffRows} from "./diffFold";
import {layoutGraph} from "./graph";
import {DEFAULT_SETTINGS,EMPTY_WORKSPACE,readStored,writeStored,registerProject,removeProject,saveContext,fetchIntervalMs,rememberSummary,loadSummaryCache,saveSummaryCache,workspaceName,
  orderedWorkspaces,workspaceProject,selectWorkspace,saveCustomWorkspace,removeCustomWorkspace,updateProjectStatus} from "./workspace";
import {SettingsDialog,ConnectDialog} from "./WorkspaceDialogs";
import ManageWorkspaces,{WorkspaceIcon} from "./ManageWorkspaces";
import useWorkspaceSync from "./useWorkspaceSync";
import RevisionInspector from "./RevisionInspector";
import PartialStaging from "./PartialStaging";
import StashManager from "./StashManager";
import RebaseDialog from "./RebaseDialog";
import WorkspaceToolbar from "./WorkspaceToolbar";
import RepositoryTools from "./RepositoryTools";
import OperationLogs from "./OperationLogs";
import {HistoryConsoleTabs, OperationConsoleTabs} from "./GitConsole";
import PullRequests from "./PullRequests";
import BranchContextMenu from "./BranchContextMenu";
import BranchActionDialog from "./BranchActionDialog";
import PushReviewDialog from "./PushReviewDialog";
import CreateBranchDialog from "./CreateBranchDialog";
import BranchHistory from "./BranchHistory";
import CommitHistoryLayout from "./CommitHistoryLayout";
import BranchSidebar from "./BranchSidebar";
import WorkspaceNavigation from "./WorkspaceNavigation";
import LayoutControls,{ResizeHandle} from "./LayoutControls.jsx";
import {normalizeLayout} from "./workspaceLayout.js";
import ProjectNavbar from "./ProjectNavbar";
import PanelWindow from "./PanelWindow";
import {formatCommitDate} from "./commitDate";
import ProjectFiles from "./ProjectFiles";
import ReviewScroll from "./ReviewScroll";
import ReviewSteps from "./ReviewSteps";
import {changeStarts,reviewShortcuts} from "./reviewNavigation";
import {useFileDrafts,draftKey} from "./useFileDrafts";
import {Bookmark,FileText} from "lucide-react";
import WorkspaceHome from "./WorkspaceHome";
import FileTypeIcon from "./FileTypeIcon";
import {demoPatch,demoApply} from "./partial";
import RunProfiles from "./RunProfiles.jsx";
import PackageRunToolbar from "./PackageRunToolbar.jsx";
import {packageRunHistoryKey,scriptRunKey,updateScriptRun} from "./packageRunHistory.js";
import RunAnything from "./RunAnything.jsx";
import FileHistory from "./FileHistory.jsx";
import FindInFiles from "./FindInFiles.jsx";
import RecentLocations from "./RecentLocations.jsx";
import LocalComparison from "./LocalComparison.jsx";
import ChangeLists from "./ChangeLists.jsx";
import {recentLocationsKey,worktreeLocations,visitLocation,moveLocation,updateLocationPosition} from "./recentLocations.js";
import {bookmarkKey,bookmarksKey,editBookmark} from "./fileBookmarks.js";
import {changelistsKey,worktreeChangelists,groupForFile,saveGroup,removeGroup,assignGroup,reconcileChangelists,unassignedGroup} from "./changelists.js";
import {runCatalog,runPackageCatalogKey,registeredPackages} from "./runCatalog.js";
const TerminalPanel=lazy(()=>import("./TerminalPanel"));
const MergeEditor=lazy(()=>import("./MergeEditor"));
import "./style.css";
import "./narrow-layout.css";
import "./scrollbars.css";
import "./diff-fold.css";
import "./history-list.css";
import "./branch-context.css";
import "./branch-browser.css";
import "./project-files.css";
import "./workspace-rail.css";
import "./workspace-layout.css";
import "./panel-window.css";
import "./task-status.css";

const demoConflict={ours:'export const sessionConfig = {\n  timeout: 3600,\n  secure: true,\n};\n',theirs:'export const sessionConfig = {\n  timeout: 7200,\n  secure: true,\n};\n',current:'export const sessionConfig = {\n<<<<<<< HEAD\n  timeout: 3600,\n=======\n  timeout: 7200,\n>>>>>>> develop\n  secure: true,\n};\n'};
const shortName=p=>p?.split("/").pop()||"";
function TaskStatus(){
  const tasks=useSyncExternalStore(subscribeTasks,getTasks,getTasks);
  const [visible,setVisible]=useState(false),[expanded,setExpanded]=useState(false);
  const active=tasks.length>0;
  useEffect(()=>{
    if(!active){setVisible(false);setExpanded(false);return;}
    const timer=setTimeout(()=>setVisible(true),180);return()=>clearTimeout(timer);
  },[active]);
  if(!active||!visible)return null;
  return <div className="task-status"><button className="task-status-button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
    <span className="task-spinner" aria-hidden="true"/><span role="status">{tasks[0].label}…{tasks.length>1?` (+${tasks.length-1})`:""}</span>
  </button>{expanded&&<div className="task-status-list" aria-label="Background tasks">{tasks.map(task=><div key={task.id}>
    <span>{task.label}</span><small>{task.path}</small></div>)}</div>}</div>;
}
const folderName=p=>p?.split("/").slice(0,-1).join("/")||"";
const CHANGE_PAGE_SIZE=250;
function pageChangeGroups(groups,page) {
  const start=page*CHANGE_PAGE_SIZE,end=start+CHANGE_PAGE_SIZE;
  let offset=0;
  return groups.flatMap(([dir,files])=>{
    const from=Math.max(0,start-offset),to=Math.min(files.length,end-offset);
    offset+=files.length;
    return from<to?[[dir,files.slice(from,to)]]:[];
  });
}
function Highlight({text=""}) {
  const tokens=text.split(/(\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:import|from|export|class|async|private|constructor|return|if|throw|new|const|true|false|number|string|await|function)\b|\b\d+\b)/g);
  return tokens.map((t,i)=><span key={i} className={/^\/\//.test(t)?"tok-comment":/^["']/.test(t)?"tok-string":/^\d+$/.test(t)?"tok-num":/^(import|from|export|class|async|private|constructor|return|if|throw|new|const|true|false|number|string|await|function)$/.test(t)?"tok-key":""}>{t}</span>);
}
function DiffView({content,mode}) {
  const rows=useMemo(()=>content.tooLarge||content.binary?[]:previewDiffRows(content.original,content.modified),[content]);
  const omitted=useMemo(()=>rows.find(r=>r.kind==="omitted"),[rows]);
  const [folded,setFolded]=useState(false);
  const [expanded,setExpanded]=useState(()=>new Set());
  const foldedRows=useMemo(()=>foldDiffRows(rows,expanded),[rows,expanded]);
  const canFold=useMemo(()=>foldDiffRows(rows).some(r=>r.kind==="fold"),[rows]);
  const shown=folded?foldedRows:rows;
  const display=useMemo(()=>mode==="split"?shown:shown.flatMap(r=>
    r.kind==="same"||r.kind==="omitted"||r.kind==="fold"?[r]:[
      ...(r.left!==undefined?[{left:r.left,ln:r.ln}]:[]),
      ...(r.right!==undefined?[{right:r.right,rn:r.rn}]:[])
    ]),[shown,mode]);
  const root=useRef(null);
  const [changeIndex,setChangeIndex]=useState(-1),moving=useRef(false);
  const changes=useMemo(()=>changeStarts(display),[display]);
  const [windowRows,setWindowRows]=useState([0,100]);
  const large=display.length>500;
  React.useLayoutEffect(()=>{setChangeIndex(-1);},[content,mode,folded,expanded]);
  function changeTop(index) {
    const node=root.current,viewport=node?.parentElement;
    if(!node||!viewport)return 0;
    const offset=node.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop;
    const row=changes[index];
    if(large)return offset+row*21;
    const child=node.children[row];
    return child?child.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop:offset;
  }
  function goToChange(index) {
    const viewport=root.current?.parentElement;
    if(!viewport)return;
    moving.current=true;setChangeIndex(index);
    viewport.scrollTop=Math.max(0,changeTop(index)-32);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{moving.current=false;}));
  }
  React.useEffect(()=>{
    const viewport=root.current?.parentElement;
    if(!viewport)return;
    const onScroll=()=>{
      if(moving.current)return;
      const top=viewport.scrollTop+40;
      let low=0,high=changes.length;
      while(low<high){const mid=(low+high)>>>1;if(changeTop(mid)<=top)low=mid+1;else high=mid;}
      setChangeIndex(low-1);
    };
    viewport.addEventListener("scroll",onScroll);
    return()=>viewport.removeEventListener("scroll",onScroll);
  },[changes,large]);
  React.useLayoutEffect(()=>{
    if(root.current?.parentElement)root.current.parentElement.scrollTop=0;
  },[content,mode,folded]);
  React.useLayoutEffect(()=>{setExpanded(new Set());},[content]);
  React.useLayoutEffect(()=>{
    const viewport=root.current?.parentElement;
    if(!viewport)return;
    if(!large)return;
    function update(){
      // Both layouts use the fixed 21px line height in style.css.
      const top=Math.floor(viewport.scrollTop/21);
      const start=Math.max(0,top-16),end=top+Math.ceil(viewport.clientHeight/21)+16;
      setWindowRows(old=>old[0]===start&&old[1]===end?old:[start,end]);
    }
    update();
    const observer=new ResizeObserver(update);
    observer.observe(viewport);
    viewport.addEventListener("scroll",update);
    return ()=>{observer.disconnect();viewport.removeEventListener("scroll",update);};
  },[display,large]);
  const [start,end]=large?windowRows:[0,display.length];
  const visible=display.slice(start,end);
  const style=large?{paddingTop:start*21,paddingBottom:Math.max(0,display.length-end)*21}:undefined;
  if(content.tooLarge)return <div className="empty-diff" role="status">File exceeds the 2 MiB preview limit. Use an external viewer to inspect it.</div>;
  if(content.binary)return <div className="empty-diff" role="status">Binary file. Text comparison is unavailable.</div>;
  if(omitted?.reason==="line_limit")return <div className="empty-diff" role="status">File exceeds the {MAX_PREVIEW_LINES.toLocaleString("en-US")} line preview limit. Use an external viewer to inspect it.</div>;
  if(omitted)return <div className="empty-diff" role="status">
    Partial diff. Comparison limit reached. The middle section ({omitted.oldCount} original and {omitted.newCount} modified lines) is unverified.
    {rows[0]!==omitted&&<div>Matching prefix: {rows.indexOf(omitted)} lines</div>}
    {rows.at(-1)!==omitted&&<div>Matching suffix: {rows.length-rows.indexOf(omitted)-1} lines</div>}
  </div>;
  if(!rows.length) return <div className="empty-diff">No text changes to display.</div>;
  const controls=<><ReviewSteps label="Change" index={changeIndex} count={changes.length} onStep={goToChange} shortcut={reviewShortcuts.change}/>
    {canFold&&<div className="diff-fold-controls"><button aria-pressed={folded} onClick={()=>{
    setFolded(value=>!value);setExpanded(new Set());
  }}>Fold unchanged</button></div>}</>;
  const foldRow=r=><button className="diff-fold-row" key={"fold"+r.foldKey} onClick={()=>setExpanded(old=>new Set([...old,r.foldKey]))}>
    Show {r.count} unchanged lines</button>;
  if(mode==="inline") return <>{controls}<div className="unified" ref={root} style={style}>{visible.flatMap((r,index)=>{
    const i=start+index;
    if(r.kind==="fold")return [foldRow(r)];
    const line=(text,n,kind,key)=> <div className={"unified-line "+kind} key={key}><span className="line-no">{n}</span><span className="sign">{kind==="add"?"+":kind==="remove"?"−":""}</span><code><Highlight text={text}/></code></div>;
    return r.kind==="same"?[line(r.right,r.rn,"same",i+"s")]:[
      ...(r.left!==undefined?[line(r.left,r.ln,"remove",i+"l")]:[]),
      ...(r.right!==undefined?[line(r.right,r.rn,"add",i+"r")]:[])];
  })}</div></>;
  const cell=(text,num,kind)=> <div className={"diff-cell "+(text===undefined?"blank":kind)}>
    <span className="line-no">{num??""}</span><code title={text}><Highlight text={text??""}/></code></div>;
  return <>{controls}<div className={"split-diff"+(large?" virtual-diff":"")} ref={root} style={style}>{visible.map((r,i)=>r.kind==="fold"?foldRow(r):<div className="diff-row" key={start+i}>
    {cell(r.left,r.ln,r.kind==="same"?"same":"remove")}
    {cell(r.right,r.rn,r.kind==="same"?"same":"add")}
  </div>)}</div></>;
}
function inScope(change,scope) {
  return scope==="staged"
    ? change.index!==" "&&change.index!=="?"&&!change.conflict
    : change.work!==" "||change.index==="?"||change.conflict;
}
function App() {
  const [settings,setSettings]=useState(()=>({...DEFAULT_SETTINGS,...readStored("branchdesk.settings",{})}));
  const [layout,setLayout]=useState(()=>normalizeLayout(readStored("branchdesk.layout",null)));
  useEffect(()=>{writeStored("branchdesk.layout",layout);},[layout]);
  const [workspace,setWorkspace]=useState(()=>readStored("branchdesk.workspace",EMPTY_WORKSPACE));
  const [dialog,setDialog]=useState("");
  const [workspaceToManage,setWorkspaceToManage]=useState("");
  const [projectToRemove,setProjectToRemove]=useState(null);
  // A failed open keeps the current session usable. Each successful open
  // gets a fresh identity, even when returning to the same worktree.
  const openSequence=useRef(0);
  const activeSession=useRef(null);
  const historySequence=useRef(0);
  const historyPageTask=useRef(null),historyOffset=useRef(0);
  const historyOwner=useRef(null),historyRestore=useRef("");
  const selectedRestore=useRef("");
  const [historyMore,setHistoryMore]=useState(false),[historyLoading,setHistoryLoading]=useState(false);
  const contentSequence=useRef(0);
  const session=activeSession.current;
  const [opening,setOpening]=useState(null);
  const summaries=useRef(null);
  if(!summaries.current)summaries.current=loadSummaryCache();
  function recordSummary(state){rememberSummary(summaries.current,state);saveSummaryCache(summaries.current);}
  function forgetSummary(path){summaries.current.delete(path);saveSummaryCache(summaries.current);}
  const openTask=useRef(null);
  const isCurrent=()=>session===activeSession.current;
  const autoFetchTask=useRef(null);
  const autoFetchInFlight=useRef(new Set());
  const [fetchTick,setFetchTick]=useState(0);
  const refreshTask=useRef(null);
  const lightRefreshTask=useRef(null);
  const latest=useRef(null);
  const workspaceSync=useWorkspaceSync(path=>{
    forgetSummary(path);
    if(!latest.current.repo.demo&&latest.current.repo.path===path) {
      return latest.current.refreshAfterWrite();
    } else {
      const checkedAt=Date.now();
      return request(path,"status").then(state=>setWorkspace(current=>updateProjectStatus(current,state,checkedAt)));
    }
  });
  const [fetchStatus,setFetchStatus]=useState(null);
  const [repo,setRepo]=useState(createDemo);
  const [home,setHome]=useState(()=>import.meta.env.VITE_BRANCHDESK_TEST_EXAMPLE !== "1" || new URLSearchParams(location.search).has("home"));
  const [selected,setSelected]=useState("src/services/auth.service.ts");
  const [content,setContent]=useState(demoContents["src/services/auth.service.ts"]);
  const [scope,setScope]=useState("work");
  const [page,setPage]=useState("changes");
  const [toolsTab,setToolsTab]=useState("worktrees");
  const [fileSearchOpen,setFileSearchOpen]=useState(false);
  const [localComparison,setLocalComparison]=useState(null);
  const comparisonFocus=useRef(null);
  function showLocalComparison(options={}) {
    comparisonFocus.current=document.activeElement;
    setLocalComparison({...options,worktree:repo.path,branch:repo.branch});
  }
  function closeLocalComparison() {
    setLocalComparison(null);
    requestAnimationFrame(()=>{
      if(comparisonFocus.current?.isConnected)comparisonFocus.current.focus();
      else document.querySelector(".search-trigger")?.focus();
    });
  }
  useEffect(()=>{setLocalComparison(null);},[repo.path,repo.branch,home]);
  const [locations,setLocations]=useState(()=>readStored(recentLocationsKey,{}));
  const [locationsOpen,setLocationsOpen]=useState(false),[diffLocation,setDiffLocation]=useState(null);
  const [bookmarks,setBookmarks]=useState(()=>readStored(bookmarksKey,{})),[bookmarkError,setBookmarkError]=useState("");
  const locationFocus=useRef(null),locationSequence=useRef(0);
  const worktreeKey=repo.demo?"example":repo.path;
  const [changelists,setChangelists]=useState(()=>readStored(changelistsKey,{}));
  const [groupFilter,setGroupFilter]=useState(null);
  const changelist=worktreeChangelists(changelists,worktreeKey);
  const activeChangelist=groupFilter?.path===worktreeKey?groupFilter.id:"";
  useEffect(()=>writeStored(changelistsKey,changelists),[changelists]);
  function updateChangelist(change) {
    setChangelists(all=>{
      const current=worktreeChangelists(all,worktreeKey),next=change(current);
      return next===current?all:{...all,[worktreeKey]:next};
    });
  }
  useEffect(()=>{
    if(!repo.loadingStatus&&!opening&&!home)updateChangelist(current=>reconcileChangelists(current,repo.changes));
  },[worktreeKey,repo.changes,repo.loadingStatus,opening,home]);
  function filterChangelist(id){setGroupFilter(id?{path:worktreeKey,id}:null);}
  function renameChangelist(id,name) {
    const groups=saveGroup(changelist,id,name).groups;
    updateChangelist(current=>({...current,groups}));
  }
  function deleteChangelist(id) {
    updateChangelist(current=>removeGroup(current,id));
    if(activeChangelist===id)filterChangelist("");
  }
  const locationContext=worktreeLocations(locations,worktreeKey);
  const savedBookmarks=bookmarks[worktreeKey]||[];
  useEffect(()=>writeStored(recentLocationsKey,locations),[locations]);
  useEffect(()=>writeStored(bookmarksKey,bookmarks),[bookmarks]);
  function bookmarkLocation(location) {
    if(location.kind!=="file")return location;
    const active=locationContext.recent.find(item=>item.kind==="file"&&item.path===location.path);
    return {...active,...location,branch:repo.branch};
  }
  function isBookmarked(location) {
    const id=bookmarkKey(bookmarkLocation(location));
    return savedBookmarks.some(item=>bookmarkKey(item)===id);
  }
  function toggleBookmark(location) {
    const target=bookmarkLocation(location);
    if(!target.path)return;
    setBookmarks(all=>editBookmark(all,worktreeKey,target,"toggle"));
  }
  function rememberLocation(location) {
    setLocations(current=>visitLocation(current,worktreeKey,location));
  }
  function rememberLocationPosition(location,coordinates) {
    setLocations(current=>updateLocationPosition(current,worktreeKey,location,coordinates));
  }
  function showRecentLocations(view="recent") {
    locationFocus.current=document.activeElement;
    setBookmarkError("");
    setLocationsOpen(view);
  }
  function closeRecentLocations() {
    setLocationsOpen(false);
    requestAnimationFrame(()=>{
      if(locationFocus.current?.isConnected)locationFocus.current.focus();
      else document.querySelector(".search-trigger")?.focus();
    });
  }
  useEffect(()=>{
    locationSequence.current++;
    setLocationsOpen(false);
    setDiffLocation(null);
  },[repo.path,repo.branch,home]);
  const [findFiles,setFindFiles]=useState(null),[fileJump,setFileJump]=useState(null);
  const findFilesFocus=useRef(null);
  function showFindInFiles() {
    findFilesFocus.current=document.activeElement;
    setFindFiles({path:repo.path,branch:repo.branch});
  }
  function closeFindInFiles(restore=true) {
    setFindFiles(null);
    if(restore)requestAnimationFrame(()=>{
      if(findFilesFocus.current?.isConnected)findFilesFocus.current.focus();
      else document.querySelector(".search-trigger")?.focus();
    });
  }
  function revealFileMatch(entry) {
    if(page!=="files")filesPreviousPage.current=page;
    const {path,line,column,top,left}=entry;
    setFileJump({path,line,column,top,left,worktree:repo.path,branch:repo.branch,id:crypto.randomUUID()});
    setPage("files");
    closeFindInFiles(false);
  }
  useEffect(()=>{setFindFiles(null);setFileJump(null);},[repo.path,repo.branch,home]);
  const fileDrafts=useFileDrafts();
  const [packageInfo,setPackageInfo]=useState(null),[packageScript,setPackageScript]=useState("");
  const [runHistory,setRunHistory]=useState(()=>readStored(packageRunHistoryKey,{}));
  const savedRuns=runHistory[repo.path]?.entries||[];
  const savedScript=savedRuns.find(run=>run.id===scriptRunKey(packageInfo?.path,packageScript));
  const runHistoryRef=useRef(runHistory);
  runHistoryRef.current=runHistory;
  const [packageSessions,setPackageSessions]=useState([]),[scriptRequest,setScriptRequest]=useState(null);
  const [profileRunning,setProfileRunning]=useState(0);
  const [runAnything,setRunAnything]=useState(null);
  const [fileHistory,setFileHistory]=useState(null),[fileHistoryMenu,setFileHistoryMenu]=useState(null);
  const historyFocus=useRef(null);
  const runProfileController=useRef(null);
  const runFocus=useRef(null);
  function showFileHistory(path,trigger=document.activeElement,restore=null) {
    if(!path||repo.demo)return;
    historyFocus.current=trigger;
    setFileHistoryMenu(null);
    setFileHistory({path,worktree:repo.path,branch:repo.branch,restore});
  }
  function showFileHistoryMenu(event,path,kind="diff") {
    if(!path)return;
    event.preventDefault();
    event.stopPropagation();
    const bounds=event.currentTarget.getBoundingClientRect();
    historyFocus.current=event.currentTarget;
    setFileHistoryMenu({path,kind,x:Math.min(event.clientX||bounds.left,innerWidth-165),
      y:Math.min(event.clientY||bounds.bottom,innerHeight-80)});
  }
  function closeFileHistory() {
    setFileHistory(null);
    requestAnimationFrame(()=>historyFocus.current?.focus());
  }
  useEffect(()=>{setFileHistory(null);setFileHistoryMenu(null);},[repo.path,repo.branch,home]);
  const packageRuns=packageSessions.filter(run=>run.status==="running");
  const terminalController=useRef(null),packageRequest=useRef(0);
  const filesPreviousPage=useRef("changes");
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
  const [stashCreateRequest,setStashCreateRequest]=useState(0);
  const [terminalVisible,setTerminalVisible]=useState(false),[terminalOpened,setTerminalOpened]=useState(false),[terminalRequest,setTerminalRequest]=useState(0);
  const [amendMessage,setAmendMessage]=useState("");
  const [query,setQuery]=useState("");
  const [palette,setPalette]=useState(false);
  const [collapsed,setCollapsed]=useState(()=>window.innerWidth<=600);
  const beforeNarrow=useRef(false),collapsedRef=useRef(collapsed);
  collapsedRef.current=collapsed;
  useEffect(()=>{
    const media=window.matchMedia("(max-width: 600px)");
    function resize(){
      if(media.matches){beforeNarrow.current=collapsedRef.current;setCollapsed(true);}
      else setCollapsed(beforeNarrow.current);
    }
    media.addEventListener("change",resize);
    return()=>media.removeEventListener("change",resize);
  },[]);
  const [historySelected,setHistorySelected]=useState(0);
  const [compareTarget,setCompareTarget]=useState("");
  const [branchMenu,setBranchMenu]=useState(null),[branchDialog,setBranchDialog]=useState(null);
  const [createBranchOpen,setCreateBranchOpen]=useState(false);
  const [branchHistory,setBranchHistory]=useState("");
  const [reference,setReference]=useState(null);
  const [logFilter,setLogFilter]=useState(null);
  const logReference=logFilter?.repoPath===repo.path?logFilter.reference:null;
  const selectedReference=reference&&(reference.kind!=="branch"||repo.branches.includes(reference.name))?reference:
    (repo.branch||repo.branches[0])?{name:repo.branch||repo.branches[0],kind:"branch"}:null;
  useEffect(()=>{setReference(null);},[repo.path,repo.demo]);
  function selectReference(name,kind){
    if(page==="history"){
      setLogFilter({repoPath:repo.path,reference:{name,kind}});
    }else{
      setReference({name,kind});
      setPage("branches");
    }
  }
  const branchTrigger=useRef(null);
  const [partial,setPartial]=useState(null);
  const [demoIndex,setDemoIndex]=useState({});
  const [repos,setRepos]=useState(()=>{try{return JSON.parse(localStorage.getItem("branchdesk.repos")||"[]")}catch{return []}});

  const conflictCount=repo.changes.filter(c=>c.conflict).length;
  const projectDraftCount=useMemo(()=>[...fileDrafts.drafts.current.keys()].filter(key=>
    JSON.parse(key)[0]===(repo.demo?"example":repo.path)).length,[fileDrafts.count,repo.demo,repo.path]);
  const stagedCount=repo.changes.filter(c=>c.index!==" " && c.index!=="?" && !c.conflict).length;
  const changedCount=repo.changes.filter(c=>c.work!==" " || c.index==="?").length;
  const selectedChange=repo.changes.find(c=>c.path===selected);
  const diffReference={kind:"diff",path:selected,scope,branch:repo.branch};
  useEffect(()=>{
    if(!home&&!opening&&page==="changes"&&selectedChange)rememberLocation(diffReference);
  },[home,opening,page,worktreeKey,selected,scope,repo.branch,Boolean(selectedChange)]);
  async function openLocation(location,delta=0) {
    const sequence=++locationSequence.current;
    const current=()=>locationSequence.current===sequence&&latest.current.repo.path===repo.path;
    if(location.kind==="diff"){
      if(location.branch!==repo.branch){flash("This diff belongs to another branch of the worktree.");return;}
      let changes=repo.changes;
      try {
        if(repo.loadingStatus&&!repo.demo)changes=(await request(repo.path,"worktree_status")).changes;
      }catch(error){if(current())flash(String(error));return;}
      if(!current())return;
      if(!changes?.some(change=>change.path===location.path&&inScope(change,location.scope))){
        flash("This file no longer has a diff in the selected scope.");
        return;
      }
    }
    if(!current())return;
    if(delta)setLocations(all=>moveLocation(all,worktreeKey,delta).state);
    else rememberLocation(location);
    setLocationsOpen(false);
    setFileHistory(null);
    if(location.kind==="file")revealFileMatch(location);
    if(location.kind==="revision")showFileHistory(location.historyPath||location.path,locationFocus.current,location);
    if(location.kind==="diff"){
      setDiffLocation(location);
      filterChangelist("");
      setPage("changes");
      setScope(location.scope);
      setSelected(location.path);
    }
  }
  async function openBookmark(bookmark) {
    setBookmarkError("");
    const sequence=++locationSequence.current;
    const current=()=>locationSequence.current===sequence&&latest.current.repo.path===repo.path;
    if(bookmark.kind!=="revision"&&bookmark.branch!==repo.branch){
      setBookmarkError("This bookmark belongs to another branch.");
      return;
    }
    try {
      if(bookmark.kind==="diff"&&!repo.loadingStatus&&!repo.changes.some(change=>
        change.path===bookmark.path&&inScope(change,bookmark.scope))){
        throw Error("This file no longer has a diff in the bookmarked scope.");
      }
      if(bookmark.kind==="file"&&!repo.demo){
        await request(repo.path,"project_file_preview",bookmark.path,"{}");
      }
      if(bookmark.kind==="revision"){
        const content=await request(repo.path,"file_history_content",bookmark.historyPath||bookmark.path,JSON.stringify({
          selected:{hash:bookmark.revision,path:bookmark.path},local:false
        }));
        if(content.selectedMissing)throw Error("The file is unavailable at the bookmarked revision.");
      }
      if(current())openLocation(bookmark.kind==="file"?{...bookmark,branch:undefined}:bookmark);
    }catch(error){if(current())setBookmarkError(String(error));}
  }
  function travelLocation(delta) {
    const {location}=moveLocation(locations,worktreeKey,delta);
    if(location)openLocation(location,delta);
  }
  const previewOverLineLimit=useMemo(()=>exceedsLineLimit(content.original)||exceedsLineLimit(content.modified),[content]);
  const [folderClosed,setFolderClosed]=useState({});
  const context=()=>({selected,scope,page:page==="branchHistory"?"branches":page,mode,message,logOpen,folderClosed,
    historyHash:log[historySelected]?.hash||"",compareTarget});
  latest.current={repo,selected,scope,page,workspace,context,refreshAfterWrite,session};
  function selectPackage(info,path) {
    setPackageInfo({...info,worktree:path});
    setPackageScript(["dev","start","build"].find(s=>info.scripts.includes(s))||info.scripts[0]||"");
  }
  async function openPackage(file,path=repo.path) {
    const sequence=++packageRequest.current;
    try {
      const info=await invoke("run_package_info",{path,packagePath:file});
      if(sequence===packageRequest.current&&latest.current.repo.path===path){
        selectPackage(info,path);
        if(file!=="package.json"){
          const registered=readStored(runPackageCatalogKey,{});
          writeStored(runPackageCatalogKey,{...registered,[path]:registeredPackages(registered[path]||[],file)});
        }
      }
      return info;
    }catch{
      if(sequence===packageRequest.current&&latest.current.repo.path===path)setPackageInfo(null);
      return null;
    }
  }
  useEffect(()=>writeStored(packageRunHistoryKey,runHistory),[runHistory]);
  function rememberScript(run,action) {
    const {path=repo.path,packagePath,script,manager,args,env,label}=run;
    setRunHistory(history=>updateScriptRun(history,path,{packagePath,script,manager,args:args||[],env:env||{},label:label||""},action));
    if(action==="edit"&&packageInfo?.path===packagePath&&packageScript===script){
      setPackageInfo(info=>({...info,manager:info.available.includes(manager)?manager:""}));
    }
  }
  async function chooseRecent(run,path=repo.path) {
    const sequence=++packageRequest.current;
    try {
      const info=await invoke("run_package_info",{path,packagePath:run.packagePath});
      if(sequence!==packageRequest.current||latest.current.repo.path!==path)return;
      if(!info.scripts.includes(run.script))throw Error(`Script ${run.script} is unavailable in ${run.packagePath}.`);
      setPackageInfo({...info,worktree:path,manager:info.available.includes(run.manager)?run.manager:""});
      setPackageScript(run.script);
      setRunHistory(history=>updateScriptRun(history,path,run,"select"));
    }catch(error){
      if(sequence===packageRequest.current&&latest.current.repo.path===path){
        flash(String(error));
        if(!latest.current.repo.demo)await openPackage("package.json",path);
      }
    }
  }
  useEffect(()=>{
    setPackageInfo(null);setPackageScript("");setScriptRequest(null);
    if(home||repo.demo||!isDesktop())return;
    const history=runHistoryRef.current[repo.path];
    const recent=history?.entries.find(run=>run.id===history.selected);
    if(recent)chooseRecent(recent,repo.path);
    else openPackage("package.json",repo.path);
    return()=>{packageRequest.current++;};
  },[repo.path,repo.branch,repo.demo,home]);
  async function runPackage(file,script,manager,config) {
    if(repo.demo)return false;
    if(fileDrafts.drafts.current.has(draftKey(repo,file))){flash("Save or reload package.json before running.");return false;}
    const path=repo.path;
    const branch=repo.branch;
    if(!manager) {
      const info=await openPackage(file,path);
      manager=info?.manager;
      if(!manager){flash("Select an available package manager in the top bar.");return false;}
    }
    if(latest.current.repo.path!==path||latest.current.repo.branch!==branch)return false;
    const settings=config||savedRuns.find(run=>run.id===scriptRunKey(file,script));
    setPackageScript(script);
    setScriptRequest({id:crypto.randomUUID(),path,project:repo.name,packagePath:file,script,manager,
      args:settings?.args||[],env:settings?.env||{},label:settings?.label||""});
    setTerminalOpened(true);setTerminalVisible(true);
    return true;
  }
  function showRunAnything() {
    runFocus.current=document.activeElement;
    setRunAnything({path:repo.path,branch:repo.branch});
  }
  function closeRunAnything(restore=true) {
    setRunAnything(null);
    if(restore)requestAnimationFrame(()=>{
      if(runFocus.current?.isConnected)runFocus.current.focus();
      else document.querySelector(".search-trigger")?.focus();
    });
  }
  useEffect(()=>{setRunAnything(null);},[repo.path,repo.branch,home]);
  async function loadRunCatalog(signal) {
    const registered=readStored(runPackageCatalogKey,{})[repo.path]||[];
    const paths=[...new Set(["package.json",...registered,...savedRuns.map(run=>run.packagePath)])].slice(0,32);
    const packages=[];
    let unavailable=0;
    for(let offset=0;offset<paths.length;offset+=4){
      signal.throwIfAborted();
      const results=await Promise.allSettled(paths.slice(offset,offset+4).map(packagePath=>
        invoke("run_package_info",{path:repo.path,packagePath})));
      results.forEach((result,index)=>{
        if(result.status==="fulfilled")packages.push(result.value);
        else if(paths[offset+index]!=="package.json")unavailable++;
      });
    }
    signal.throwIfAborted();
    return {entries:runCatalog(packages,savedRuns,runProfileController.current.profiles()),unavailable};
  }
  async function confirmRunSuggestion(entry) {
    if(!runAnything||latest.current.repo.path!==runAnything.path||latest.current.repo.branch!==runAnything.branch)
      throw Error("The active worktree changed.");
    if(entry.profile){
      await runProfileController.current.start(entry.profile.id);
      setPage("runs");
    }else if(!await runPackage(entry.packagePath,entry.script,entry.manager,entry.config)){
      throw Error("Save or reload package.json before running.");
    }
  }
  function packageIsRunning(file,script,manager) {
    return packageRuns.some(r=>r.path===repo.path&&r.packagePath===file&&r.script===script);
  }
  async function runEditorScript(file,script) {
    const info=packageInfo?.worktree===repo.path&&packageInfo.path===file?packageInfo:await openPackage(file);
    if(info&&packageIsRunning(file,script))terminalController.current?.stopScript(file,script,repo.path);
    else if(info)await runPackage(file,script,info.manager);
  }
  useEffect(()=>{setTerminalVisible(false);},[repo.path]);
  useEffect(()=>{
    const key=e=>{
      if(localComparison)return;
      if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="f"&&!home&&!repo.demo&&!dialog&&!merge&&!partial&&!fileHistory&&!locationsOpen&&!runAnything){
        e.preventDefault();e.stopPropagation();
        showFindInFiles();
        return;
      }
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="e"&&!home&&!dialog&&!merge&&!partial&&!fileHistory&&!findFiles&&!runAnything){
        e.preventDefault();e.stopPropagation();showRecentLocations();return;
      }
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="p"&&!home&&!dialog&&!merge&&!partial){
        e.preventDefault();e.stopPropagation();
        if(page!=="files")filesPreviousPage.current=page;
        setPage("files");setFileSearchOpen(true);
      }
    };
    window.addEventListener("keydown",key,true);return()=>window.removeEventListener("keydown",key,true);
  },[home,dialog,merge,partial,page,repo.demo,repo.path,repo.branch,fileHistory,locationsOpen,runAnything,findFiles,localComparison]);
  useEffect(()=>{
    const key=e=>{
      if(dialog==="workspaces")return;
      if((e.ctrlKey||e.metaKey)&&e.key.charCodeAt(0)===96&&!repo.demo){
        e.preventDefault();setTerminalOpened(true);
        if(terminalVisible)setTerminalVisible(false);
        else {setTerminalVisible(true);setTerminalRequest(n=>n+1);}
      }
    };
    window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[repo.demo,terminalVisible,dialog]);
  useEffect(()=>{writeStored("branchdesk.settings",settings);},[settings]);
  useEffect(()=>{
    const saved=repo.demo?workspace:saveContext(workspace,repo.path,context());
    const timer=setTimeout(()=>writeStored("branchdesk.workspace",saved),250);
    return()=>clearTimeout(timer);
  },[workspace,repo.path,repo.demo,selected,scope,page,mode,message,logOpen,folderClosed,historySelected,log,compareTarget]);
  useEffect(()=>{
    if(isDesktop()&&settings.restoreWorkspace&&workspace.activePath)
      openRepo(workspace.activePath,workspace.activeGroup);
  },[]);
  function flash(s){setNotice(s); }
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(""),4500);return()=>clearTimeout(t)},[notice]);
  async function readHistory(path,owner,restoreHash="") {
    historyOwner.current=owner;
    const sequence=++historySequence.current;
    historyPageTask.current=null;historyOffset.current=null;setHistoryLoading(false);setHistoryMore(false);
    let history=await request(path,"log").catch(()=>[]);
    let lastPageSize=history.length;
    while(restoreHash&&!history.some(c=>c.hash===restoreHash)&&lastPageSize===100&&
      activeSession.current===owner&&historySequence.current===sequence){
      const page=await request(path,"log_page",String(history.length)).catch(()=>[]);
      lastPageSize=page.length;history=[...history,...page];
    }
    if(activeSession.current===owner&&historySequence.current===sequence){
      historyOffset.current=history.length;setHistoryMore(lastPageSize===100);setLog(history);
      if(restoreHash){const index=history.findIndex(c=>c.hash===restoreHash);if(index>=0)setHistorySelected(index);}
    }
  }
  async function loadHistoryPage() {
    if(repo.demo||historyPageTask.current||historyOffset.current===null||!historyMore)return;
    const task={owner:activeSession.current,sequence:historySequence.current};
    const valid=()=>historyPageTask.current===task&&activeSession.current===task.owner&&historySequence.current===task.sequence;
    historyPageTask.current=task;setHistoryLoading(true);
    try {
      const page=await request(repo.path,"log_page",String(historyOffset.current));
      if(!valid())return;
      historyOffset.current+=page.length;setHistoryMore(page.length===100);
      setLog(previous=>{
        const seen=new Set(previous.map(c=>c.hash));
        return [...previous,...page.filter(c=>{if(seen.has(c.hash))return false;seen.add(c.hash);return true;})];
      });
    } catch(e){if(valid())flash(String(e));}
    finally{if(valid()){historyPageTask.current=null;setHistoryLoading(false);}}
  }
  async function refresh(r=repo,kind="full",forceHistory=false) {
    if(r.demo||!isCurrent()) return;
    if(refreshTask.current?.session===session){
      const running=refreshTask.current;
      if(forceHistory&&running.initial){
        await running.promise;
        if(!isCurrent())return;
        if(refreshTask.current===running)refreshTask.current=null;
        return refresh(latest.current.repo,"full",true);
      }
      return running.promise;
    }
    const task={session,initial:!!r.loadingStatus&&kind==="full"};
    const valid=()=>isCurrent()&&refreshTask.current===task;
    refreshTask.current=task;
    task.promise=(async()=>{
      let response;
      if(r.loadingStatus&&kind==="full"){
        const work=await request(r.path,"worktree_status");
        if(!valid())return;
        const early={...r,...work,loadingStatus:false};
        setRepo(early);
        const visible=early.changes.filter(c=>inScope(c,latest.current.scope));
        const desired=selectedRestore.current;selectedRestore.current="";
        setSelected(visible.find(c=>c.path===desired)?.path||visible[0]?.path||"");
        try{
          const metadata=await request(r.path,"status_metadata");
          response={...early,...metadata,changes:work.changes};
        }catch(error){
          if(valid())setRepo(current=>({...current,syncStatus:{state:"error",message:String(error)}}));
          throw error;
        }
      }else response=await request(r.path,kind==="worktree"?"worktree_status":"status");
      if(!valid())return;
      const state=kind==="worktree"?{...latest.current.repo,...response}:response;
      recordSummary(state);
      const checkedAt=Date.now();
      setWorkspace(current=>updateProjectStatus(current,state,checkedAt,kind==="worktree"));
      const previous=latest.current.repo;
      const next={...state,demo:false,loadingStatus:false};
      const unchanged=JSON.stringify(previous)===JSON.stringify(next);
      if(!unchanged)setRepo(next);
      if(historyOwner.current===session&&(forceHistory||(previous.historyKey&&state.historyKey!==previous.historyKey))) {
        await readHistory(r.path,session);
        if(!valid())return;
      }
      const current=latest.current;
      const visible=state.changes.filter(c=>inScope(c,current.scope));
      if(previous.loadingStatus&&selectedRestore.current){
        const desired=selectedRestore.current;selectedRestore.current="";
        setSelected(visible.find(c=>c.path===desired)?.path||visible[0]?.path||"");
      } else if(!visible.some(c=>c.path===current.selected))setSelected(visible[0]?.path||"");
      else if(!task.initial&&current.page==="changes"&&!visible.find(c=>c.path===current.selected)?.conflict&&
        ["index","work","conflict"].every(key=>previous.changes.find(c=>c.path===current.selected)?.[key]===visible.find(c=>c.path===current.selected)?.[key])) {
        // File contents can change while the Git status remains the same.
        const {selected:file,scope:tab}=current;
        const sequence=++contentSequence.current;
        const c=await request(r.path,"content",file,tab==="staged"?"staged":"work");
        if(valid()&&sequence===contentSequence.current&&latest.current.selected===file&&latest.current.scope===tab)
          setContent(old=>old.original===c.original&&old.modified===c.modified&&old.tooLarge===c.tooLarge&&old.binary===c.binary?old:c);
      }
      return state;
    })();
    try{return await task.promise;}
    catch(e){if(valid()){forgetSummary(r.path);throw e;}}
    finally{if(refreshTask.current===task)refreshTask.current=null;}
  }
  async function refreshLight(path,owner){
    if(lightRefreshTask.current?.owner===owner)return;
    const task={owner};lightRefreshTask.current=task;
    try{
      const light=await request(path,"open_light");
      if(activeSession.current!==owner||!latest.current.repo.loadingStatus)return;
      setRepo(current=>current.path===path&&current.loadingStatus?{...current,...light,loadingStatus:true}:current);
      if(historyOwner.current===owner)await readHistory(path,owner);
    } finally {if(lightRefreshTask.current===task)lightRefreshTask.current=null;}
  }
  // A status read started before the write cannot confirm its result.
  function refreshAfterWrite(){
    if(repo.demo)return Promise.resolve();
    forgetSummary(repo.path);
    if(!isCurrent()){
      // The write may have completed after the same worktree was reopened.
      const current=latest.current;
      if(!current.repo.demo&&current.repo.path===repo.path&&current.session===activeSession.current)
        return current.refreshAfterWrite();
      return Promise.resolve();
    }
    refreshTask.current=null;
    return refresh();
  }
  async function openRepo(path,groupId,worktreeSource="") {
    setMenu(""); if(!path)return;
    const pending=openTask.current;
    if(pending?.path===path&&pending.groupId===groupId&&pending.worktreeSource===worktreeSource)return pending.promise;
    const sequence=++openSequence.current;
    cancelReads(["open","open_worktree","open_light","open_worktree_light"]);
    const summary=summaries.current.get(path);
    setOpening({name:summary?.name||path.split(/[\\/]/).pop(),summary});
    const promise=loadRepo(path,groupId,sequence,worktreeSource);
    openTask.current={path,groupId,worktreeSource,promise};
    try {await promise;}
    finally {if(openTask.current?.promise===promise)openTask.current=null;}
  }
  async function loadRepo(path,groupId,sequence,worktreeSource) {
    try {
      const light=worktreeSource?await request(worktreeSource,"open_worktree_light",path):await request(path,"open_light");
      const state={...light,loadingStatus:true};
      if(sequence!==openSequence.current)return;
      cancelReads();
      const from=latest.current;
      const saved=from.repo.demo?from.workspace:saveContext(from.workspace,from.repo.path,from.context());
      const registered=registerProject(saved,state,groupId);
      const ctx=registered.groups.flatMap(g=>g.projects).find(p=>p.path===state.path)?.context||{};
      activeSession.current=sequence;
      openTask.current=null;
      historyOwner.current=null;historyRestore.current=ctx.page==="history"?ctx.historyHash||"":"";
      selectedRestore.current=ctx.selected||"";
      setHistorySelected(0);setCompareTarget(ctx.compareTarget||"");setHistoryAction(null);setRebaseOpen(false);
      setContent({original:"",modified:""});setLog([]);setFetchStatus(null);
      setPartial(null);setMerge(null);setOpening(null);
      setFileSearchOpen(false);
      const visible=state.changes.filter(c=>inScope(c,ctx.scope));
      const selectedPath=visible.find(c=>c.path===ctx.selected)?.path||visible[0]?.path||"";
      setWorkspace(registered);setRepo({...state,demo:false});setHome(false);setSelected(selectedPath);
      setScope(ctx.scope||"work");setPage(ctx.page||"changes");setMode(ctx.mode||settings.diffMode);
      setMessage(ctx.message||"");setLogOpen(ctx.logOpen??true);setFolderClosed(ctx.folderClosed||{});
      const next=[state.path,...repos.filter(p=>p!==state.path)];setRepos(next);localStorage.setItem("branchdesk.repos",JSON.stringify(next));
    } catch(e){
      if(sequence===openSequence.current){
        forgetSummary(path);
        setOpening(null);
        flash(String(e));
      }
    }
  }
  useEffect(()=>{
    if(repo.demo||session===null)return;
    if(["changes","files","tools"].includes(page)&&repo.loadingStatus)
      refresh().catch(e=>{if(isCurrent())flash(String(e));});
    if(page==="history"&&historyOwner.current!==session)
      readHistory(repo.path,session,historyRestore.current);
  },[session,repo.path,repo.demo,page]);
  function disconnectProject(project) {
    if(busy||opening)return;
    if(!fileDrafts.discardProject(project))return;
    const remaining=repos.filter(path=>path!==project.path);
    if(repo.path===project.path&&!repo.demo)showHome();
    setWorkspace(w=>removeProject(w,project.path));
    setRepos(remaining);
    writeStored("branchdesk.repos",remaining);
    forgetSummary(project.path);
    setProjectToRemove(null);
    flash("Project disconnected. Local files were kept.");
  }
  function manageWorkspaces(groupId="") {
    setWorkspaceToManage(groupId);
    setDialog("workspaces");
  }
  function openWorkspace(group,project=workspaceProject(workspace,group.id)) {
    if(busy)return;
    if(!project){manageWorkspaces(group.id);return;}
    if(dialog==="workspaces")setDialog("");
    if(!opening&&!home&&!repo.demo&&repo.path===project.path){
      setWorkspace(current=>selectWorkspace(current,group.id,project.path));
      return;
    }
    openRepo(project.path,group.id);
  }
  function showHome() {
    cancelReads();
    setHome(true);setMenu("");setFileSearchOpen(false);
    ++openSequence.current;
    ++historySequence.current;historyPageTask.current=null;setHistoryMore(false);setHistoryLoading(false);
    openTask.current=null;
    setHistorySelected(0);setCompareTarget("");setHistoryAction(null);setRebaseOpen(false);
    activeSession.current=null;setOpening(null);setPartial(null);setMerge(null);
    if(!repo.demo)setWorkspace(w=>({...saveContext(w,repo.path,context()),activeGroup:"",activePath:""}));
    setRepo(createDemo());setDemoIndex({});setLog(demoLog);setSelected("src/services/auth.service.ts");
    setScope("work");setPage("changes");setMessage("");setMode(settings.diffMode);setFolderClosed({});
  }
  async function addRemote(name,url) {
    await request(repo.path,"remote_add",name,url);
    if(isCurrent())await openRepo(repo.path);
  }
  async function chooseRepo() {
    setMenu("");
    if(!isDesktop()){flash("Open the desktop app to select a local repository.");return;}
    const path=await open({directory:true,multiple:false});if(path) await openRepo(path);
  }
  async function operation(action,arg="") {
    if(repo.loadingStatus&&["stage","unstage","stage_all","unstage_all","commit"].includes(action)){
      flash("Loading local changes. Please try again when ready.");return;
    }
    if(action==="fetch"&&!repo.demo)return fetchRepository(false);
    if(busy||autoFetchInFlight.current.has(repo.path))return;
    if(!repo.demo)forgetSummary(repo.path);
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
        const state=await refreshAfterWrite();
        if(!isCurrent())return;
        if(state&&(action==="stage_all"||action==="unstage_all")){
          const stage=action==="stage_all";setScope(stage?"staged":"work");
          setSelected(state.changes.find(c=>stage?c.index!==" "&&c.index!=="?"&&!c.conflict:c.work!==" "||c.index==="?")?.path||"");
        }
        if(action==="commit")setMessage("");
      }
      flash(action==="commit"?"Commit created":action==="stage"?"File staged":action==="unstage"?"File unstaged":"Operation completed");
    } catch(e){if(!repo.demo)await refreshAfterWrite().catch(()=>{});if(isCurrent())flash(String(e))} finally {setBusy(false)}
  }
  async function createBranch(name,checkout) {
    if(repo.demo) {
      setRepo(current=>({...current,branches:[name,...current.branches.filter(branch=>branch!==name)],branch:checkout?name:current.branch}));
    } else {
      await request(repo.path,"branch_create",name,repo.branch);
      if(checkout)await request(repo.path,"switch",name);
      await refreshAfterWrite();
    }
    setReference({name,kind:"branch"});
    flash(checkout?"Branch created and checked out":"Branch created");
  }
  // Clear the previous file or scope before painting the new diff header.
  React.useLayoutEffect(()=>{
    ++contentSequence.current;
    if(!repo.demo)setContent({original:"",modified:""});
  },[session,repo.demo,selected,scope]);
  useEffect(()=>{
    let live=true;
    const sequence=++contentSequence.current;
    const valid=()=>live&&isCurrent()&&sequence===contentSequence.current;
    if(page!=="changes"||!selected || !selectedChange){setContent({original:"",modified:""});return;}
    if(repo.demo){
      const source=demoContents[selected]||{original:"",modified:""};
      const index=demoIndex[selected]??(selectedChange.index!==" "&&selectedChange.index!=="?"?source.modified:source.original);
      setContent(scope==="staged"?{original:source.original,modified:index}:{original:index,modified:source.modified});return;
    }
    request(repo.path,"content",selected,scope==="staged"?"staged":"work").then(c=>{if(valid())setContent(c)}).catch(e=>{if(valid())flash(String(e))});
    return()=>{live=false};
  },[selected,scope,repo.path,repo.demo,selectedChange?.index,selectedChange?.work,selectedChange?.conflict,demoIndex,page]);
  useEffect(()=>{
    const key=e=>{
      if(dialog==="workspaces")return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setPalette(p=>!p);setQuery("");}
      if(e.key==="Escape"){setMenu("");setPalette(false);}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="r"){e.preventDefault();refresh(repo,"full",true).catch(e=>flash(String(e)));}
    };window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[repo,selected,dialog]);
  const watching=useRepoWatch(!repo.demo&&settings.refreshSeconds?repo.path:null,async(path,kind)=>{
    const owner=activeSession.current;
    if(latest.current.repo.path!==path)return;
    if(latest.current.repo.loadingStatus){
      if(kind!=="worktree")refreshLight(path,owner).catch(()=>{});
      return;
    }
    await refreshTask.current?.promise?.catch(()=>{});
    if(activeSession.current===owner&&latest.current.repo.path===path)
      refresh(latest.current.repo,kind==="worktree"?"worktree":"full").catch(()=>{});
  });
  useEffect(()=>{
    if(repo.demo)return;
    if(!settings.refreshSeconds)return;
    // Periodic full scans recover missed events and filesystems without notifications.
    const seconds=watching?Math.max(60,settings.refreshSeconds):settings.refreshSeconds;
    const timer=setInterval(()=>{
      if(document.hidden||busy||merge)return;
      if(latest.current.repo.loadingStatus)refreshLight(repo.path,session).catch(()=>{});
      else refresh().catch(()=>{});
    },seconds*1000);
    return()=>clearInterval(timer);
  },[session,repo.path,repo.demo,selected,busy,merge,settings.refreshSeconds,watching]);
  async function fetchRepository(automatic) {
    const current=repo;
    if(current.demo||busy||merge||(automatic&&!current.remotes.length)||autoFetchInFlight.current.has(current.path))return;
    autoFetchInFlight.current.add(current.path);
    setFetchTick(n=>n+1);
    try {
      await request(current.path,"fetch","","",automatic);
      if(!latest.current.repo.demo&&latest.current.repo.path===current.path){
        await latest.current.refreshAfterWrite();
        if(latest.current.repo.path===current.path)setFetchStatus({path:current.path,time:Date.now()});
      }
      if(!automatic&&latest.current.repo.path===current.path)flash("Fetch completed");
    } catch(e) {
      if(latest.current.repo.path===current.path)setFetchStatus({path:current.path,error:String(e),time:Date.now()});
      if(!automatic&&latest.current.repo.path===current.path)flash(String(e));
    } finally {
      autoFetchInFlight.current.delete(current.path);
      setFetchTick(n=>n+1);
    }
  }
  autoFetchTask.current=()=>fetchRepository(true);
  const fetchMs=fetchIntervalMs(settings);
  useEffect(()=>{
    if(!fetchMs||repo.demo||!repo.remotes.length||busy||merge)return;
    const timer=setTimeout(()=>autoFetchTask.current?.(),fetchMs);
    return()=>clearTimeout(timer);
  },[fetchMs,repo.path,repo.demo,repo.remotes.length,busy,merge,fetchTick]);
  async function openMerge(path) {
    setSelected(path);
    try {const data=repo.demo?demoConflict:await request(repo.path,"conflict",path);if(isCurrent())setMerge({path,data});}
    catch(e){flash(String(e))}
  }
  async function saveMerge(result) {
    setBusy(true);
    try {
      if(repo.demo) setRepo(r=>({...r,changes:r.changes.map(c=>c.path===merge.path?{...c,index:"M",work:" ",conflict:false}:c)}));
      else {await request(repo.path,"resolve",merge.path,JSON.stringify({expected:merge.data.current,snapshot:merge.data.snapshot,...(typeof result==="string"?{result}:result)}));await refreshAfterWrite();}
      setMerge(null);flash("Conflict resolved and staged");
    }catch(e){flash(String(e))}finally{setBusy(false)}
  }
  async function openPartial() {
    try {
      const staged=scope==="staged";
      const patch=repo.demo?demoPatch(staged?content.modified:content.original,staged?content.original:content.modified):
        (await request(repo.path,"partial_diff",selected,staged?"staged":"work")).patch;
      if(!isCurrent()||latest.current.selected!==selected||latest.current.scope!==scope)return;
      if(!patch.includes("@@ ")){flash("No selectable text hunks.");return;}
      setPartial({file:selected,patch,staged});
    }catch(e){if(isCurrent())flash(String(e));}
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
        await refreshAfterWrite();
      }
      setPartial(null);flash("Selected lines updated");
    }catch(e){flash(String(e));}finally{setBusy(false);}
  }
  function toggleMenu(n){setMenu(m=>m===n?"":n)}
  function openBranchMenu(e,branch,keyboard=false,kind="branch") {
    e.preventDefault();e.stopPropagation();
    const el=e.currentTarget,rect=el.getBoundingClientRect();
    branchTrigger.current=el;
    setMenu("");setBranchMenu({branch,kind,x:keyboard?rect.left+12:e.clientX,y:keyboard?rect.bottom:e.clientY});
  }
  function branchKeys(e,branch,kind="branch") {
    if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10"))openBranchMenu(e,branch,true,kind);
  }
  function closeBranchMenu(restore=false) {
    setBranchMenu(null);
    if(restore)branchTrigger.current?.focus();
  }
  function branchAction(id,branch,info,kind="branch") {
    closeBranchMenu();
    if(id==="history"&&(page==="history"||kind!=="branch")){selectReference(branch,kind);}
    else if(id==="history"){setReference({name:branch,kind:"branch"});setBranchHistory(branch);setPage("branchHistory");}
    else if(id==="compare"){setCompareTarget(branch);setPage("compare");}
    else if(id==="copy"){
      if(!navigator.clipboard){flash("Clipboard is unavailable.");return;}
      navigator.clipboard.writeText(branch).then(()=>flash("Reference name copied")).catch(e=>flash(String(e)));
    }
    else if(id==="checkout"){operation("switch",branch).then(()=>setPage("changes"));}
    else if(id==="open_worktree"&&info?.worktreePath){openRepo(info.worktreePath,undefined,repo.path);}
    else if(id==="merge")setPendingMerge(branch);
    else if(id==="cherry_pick"||id==="revert")confirmHistory(id,"refs/heads/"+branch);
    else setBranchDialog({id,branch,info});
  }
  useEffect(()=>{setBranchMenu(null);setBranchDialog(null);},[repo.path,repo.demo]);
  function confirmHistory(action,arg="") {
    if(action==="refresh_history"){refreshAfterWrite().catch(e=>flash(String(e)));return;}
    setAmendMessage("");setHistoryAction({action,arg});
  }
  const filteredChanges=useMemo(()=>activeChangelist?
    repo.changes.filter(change=>groupForFile(changelist,change.path)===activeChangelist):repo.changes,
    [repo.changes,changelist,activeChangelist]);
  const groups=useMemo(()=>{
    const out=new Map();filteredChanges.forEach(c=>{
      if(!inScope(c,scope))return;
      const dir=folderName(c.path)||"Root";
      if(!out.has(dir))out.set(dir,[]);
      out.get(dir).push(c);
    });return [...out];
  },[filteredChanges,scope]);
  const reviewFiles=groups.flatMap(([,files])=>files);
  const reviewFileIndex=reviewFiles.findIndex(c=>c.path===selected);
  const [changePage,setChangePage]=useState(0);
  const changeListRef=useRef(null);
  const changePageCount=Math.max(1,Math.ceil(reviewFiles.length/CHANGE_PAGE_SIZE));
  const currentChangePage=Math.min(changePage,changePageCount-1);
  const pageGroups=useMemo(()=>pageChangeGroups(groups,currentChangePage),[groups,currentChangePage]);
  useEffect(()=>{
    setChangePage(reviewFileIndex<0?0:Math.floor(reviewFileIndex/CHANGE_PAGE_SIZE));
  },[selected,reviewFileIndex,repo.path,scope]);
  React.useLayoutEffect(()=>{if(changeListRef.current)changeListRef.current.scrollTop=0;},[currentChangePage,repo.path,scope]);
  function selectScope(s){setScope(s);setPage("changes");const c=filteredChanges.find(c=>inScope(c,s));setSelected(c?.path||"");}
  function workspaceAction(id,arg) {
    if(id==="tools"){setToolsTab("worktrees");setPage("tools");}
    else if(id==="add_remote"){setDialog("remote");}
    else if(id==="manage_remotes"){setToolsTab("remotes");setPage("tools");}
    else if(id==="closeFiles"){setPage(filesPreviousPage.current||"changes");}
    else if(id==="files"){filesPreviousPage.current=page==="files"?"changes":page;setPage("files");}
    else if(id==="push")setBranchDialog({id:"push",branch:""});
    else if(id==="terminal"){setTerminalOpened(true);setTerminalVisible(true);setTerminalRequest(n=>n+1);}
    else if(id==="create_stash"){setStashCreateRequest(n=>n+1);setPage("stashes");}
    else if(id==="new_branch"){
      setPage("branches");
      setCreateBranchOpen(true);
    }
    else if(id==="compare"&&arg){setCompareTarget(arg);setPage("compare");}
    else if(id==="rebase"){setRebaseOpen(true);}
    else if(id==="commit"){
      setPage("changes");
      if(stagedCount)selectScope("staged");
      requestAnimationFrame(()=>document.getElementById("commit-msg")?.focus());
    } else if(["changes","branches","history","stashes","tools","pullRequests","operationLogs","runs"].includes(id)){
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
    ["Run configurations",()=>workspaceAction("runs")],
    ...(!home&&!repo.demo?[["Run Anything",showRunAnything]]:[]),
    ...(!home&&!repo.demo?[["Find in Files",showFindInFiles]]:[]),
    ...(!home?[["Recent locations",showRecentLocations],["Previous location",()=>travelLocation(-1)],
      ["Next location",()=>travelLocation(1)],["Bookmarks",()=>showRecentLocations("bookmarks")],
      ["Compare local text",()=>showLocalComparison({path:page==="changes"?selected:""})]]:[]),
    ["Manage stashes",()=>workspaceAction("stashes")],["Repository tools",()=>workspaceAction("tools")],
    ["Pull requests",()=>workspaceAction("pullRequests")],
    ["Operation logs",()=>workspaceAction("operationLogs")],
    ["View local changes",()=>{setPage("changes");setPalette(false)}],["View history",()=>{setPage("history");setPalette(false)}],
    ["Stage all changes",()=>{if(!busy&&changedCount&&!conflictCount)operation("stage_all");}],["Unstage all",()=>{if(!busy&&stagedCount&&!conflictCount)operation("unstage_all");}],
    ["Settings",()=>setDialog("settings")],["Connect repository",()=>setDialog("connect")],
    ["Fetch all remotes",()=>operation("fetch")],["Push",()=>workspaceAction("push")],["Pull",()=>operation("pull")]
  ];
  const activeGroup=workspace.groups.find(g=>g.id===workspace.activeGroup);
  return <div className={"app-shell density-"+settings.density} data-theme={settings.theme} onClick={()=>{if(menu)setMenu("")}}>
    <header className="titlebar">
      <button className="brand" title="Workspace home" onClick={showHome}><div className="brand-mark"><GitFork size={21}/></div><strong>Branchdesk</strong><span className="version">0.1</span></button>
      <div className="title-center">
        {home ? <span>Workspace home</span> : opening?<span className="opening-summary" role="status">Opening {opening.name}…
          {opening.summary&&` Last seen: ${opening.summary.branch||"detached HEAD"} · ${opening.summary.count} changed`}
        </span>:<div className="title-context">
          <span className="context-project" title={repo.name}><Folder size={15}/> {repo.name}</span>
          <button className="context-branch" aria-label="Browse current branch" title="Browse branches" onClick={()=>workspaceAction("branches")}>
            <GitBranch size={15}/> <span>{repo.branch||"Detached HEAD"}</span></button>
          <button className={"context-changes "+(conflictCount?"context-conflict":!repo.changes.length&&!repo.loadingStatus?"context-clean":"")}
            aria-label="Review changed files" title="Review local changes" onClick={()=>workspaceAction("changes")}>
            {conflictCount?<CircleAlert size={14}/>:<Layers3 size={14}/>}
            {repo.loadingStatus?(["changes","files","tools"].includes(page)?"Checking changes…":"Changes not loaded"):conflictCount?`${conflictCount} conflict${conflictCount===1?"":"s"}`:repo.changes.length?`${repo.changes.length} changed`:"Clean"}</button>
        </div>}
      </div>
      {!home&&!repo.demo&&(savedRuns.length>0||packageInfo?.worktree===repo.path&&packageInfo.scripts.length>0)&&
        <PackageRunToolbar key={repo.path} info={packageInfo?.worktree===repo.path?packageInfo:null} script={packageScript} manager={packageInfo?.manager||""}
          onScript={setPackageScript} onManager={manager=>setPackageInfo(i=>({...i,manager}))}
          onRun={runPackage} savedRuns={savedRuns} savedScript={savedScript} onRecent={chooseRecent} onSave={rememberScript}
          session={packageSessions.findLast(r=>r.path===repo.path&&r.packagePath===packageInfo?.path&&r.script===packageScript)}
          onRestart={async()=>{await terminalController.current?.stopScript(packageInfo.path,packageScript,repo.path);
            runPackage(packageInfo.path,packageScript,packageInfo.manager);}}
          onStop={()=>terminalController.current?.stopScript(packageInfo.path,packageScript,repo.path)}/>}
      <button className="search-trigger" onClick={()=>{setPalette(true);setQuery("")}}><Search size={16}/> <span>Search actions</span><kbd>Ctrl K</kbd></button>
      <button className="icon-btn" title="Manage workspaces" aria-label="Manage workspaces" disabled={busy||!!opening}
        onClick={()=>manageWorkspaces()}><LayoutGrid size={18}/></button>
      <button className="icon-btn" title="Settings" onClick={()=>setDialog("settings")}><Settings2 size={18}/></button>
    </header>
    {home&&<WorkspaceHome workspace={workspace} opening={opening} onOpen={chooseRepo} onClone={()=>setDialog("connect")}
      onProject={(p,g)=>openRepo(p.path,g)} onRemove={setProjectToRemove}/>}
    {(!home||terminalOpened)&&<div style={{display:home?"none":"contents"}}>
    <WorkspaceToolbar repo={repo} busy={busy||autoFetchInFlight.current.has(repo.path)} stagedCount={stagedCount} changedCount={changedCount}
      conflictCount={conflictCount} onAction={workspaceAction}
      onAddRemote={()=>workspaceAction("add_remote")} onManageRemotes={()=>workspaceAction("manage_remotes")}/>
    {!repo.demo&&activeGroup&&<ProjectNavbar projects={activeGroup.projects} activePath={repo.path} mode={settings.projectNavigation} disabled={busy||dialog==="workspaces"} pending={!!opening} onProject={p=>openRepo(p.path,activeGroup.id)} onRemove={setProjectToRemove} onConnect={()=>setDialog("connect")}/>}
    {(workspace.groups.length>1||(repo.demo&&workspace.groups.length>0))&&<nav className="workspace-tabs" aria-label="Workspaces">
      <span className="workspace-caption">WORKSPACES</span>
      <button className="workspace-tab" onClick={showHome}><FolderOpen size={15}/> Home</button>
      {orderedWorkspaces(workspace).map(g=><button key={g.id} className={!repo.demo&&workspace.activeGroup===g.id?"workspace-tab active":"workspace-tab"}
        aria-current={!repo.demo&&workspace.activeGroup===g.id?"page":undefined} disabled={busy} onClick={()=>openWorkspace(g)}>
        {g.custom?<WorkspaceIcon group={g}/>:<GitFork size={15}/>} {g.label}<span>{g.projects.length}</span></button>)}
    </nav>}
    <div className="body-layout" data-sidebar-side={layout.sidebarSide}>
      <WorkspaceNavigation order={layout.navOrder} onReorder={navOrder=>setLayout(l=>({...l,navOrder}))} page={page} onNavigate={workspaceAction} changes={repo.changes.length}
        conflicts={conflictCount} drafts={projectDraftCount} collapsed={collapsed} onExpand={()=>setCollapsed(false)}/>
      <aside style={{"--sidebar-width":layout.sidebarWidth+"px"}} className={"sidebar "+(collapsed?"collapsed":"")}>
        <div className="side-heading"><div className="workspace-identity"><span>WORKSPACE</span>
          <strong title={repo.demo?"Example workspace":activeGroup?.label}>{workspaceName(repo.demo?null:activeGroup)}</strong></div>
          <div className="workspace-heading-actions"><button className="icon-btn" title="Connect repository" onClick={()=>setDialog("connect")}><Plus size={16}/></button>
          <button className="icon-btn" title="Collapse sidebar" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={16}/></button></div></div>
        <div className="repo-wrap" onClick={e=>e.stopPropagation()}>
          <button className="repo-picker" onClick={()=>toggleMenu("repo")}><div className="repo-icon"><Folder size={19}/></div><span className="repo-text"><b>{repo.name}</b><small>{repo.demo?"Example repository":"Local repository"}</small></span><ChevronsUpDown size={15}/></button>
          {menu==="repo"&&<div className="dropdown repo-dropdown"><button onClick={chooseRepo}><FolderOpen size={15}/> Open repository…</button>
            {repos.map(p=><button key={p} onClick={()=>openRepo(p)}><Folder size={15}/> {p.split(/[\\/]/).pop()}</button>)}
            <button onClick={showHome}><FolderOpen size={15}/> Workspace home</button></div>}
        </div>
        <BranchSidebar key={repo.path} repo={repo} selection={page==="history"?logReference:selectedReference} onSelect={selectReference}
          onMenu={openBranchMenu} onKeys={branchKeys} onCreate={()=>{setPage("branches");setCreateBranchOpen(true);}}/>
        <div className="side-bottom"><div className="side-status"><span className="online-dot"/> {repo.demo?"Demo workspace":"Git connected"}</div><button className="icon-btn" title="Open repository" onClick={chooseRepo}><FolderOpen size={17}/></button></div>
      </aside>
      {!collapsed&&<ResizeHandle label="Resize sidebar" value={layout.sidebarWidth} min={160} max={480} direction={layout.sidebarSide==="left"?1:-1} onChange={sidebarWidth=>setLayout(l=>({...l,sidebarWidth}))}/>}
      <main className="main-area">
        <div className="workspace-bar"><div className="breadcrumb"><Folder size={15}/><span>{repo.name}</span><ChevronRight size={14}/><h1 className="workspace-title">{{changes:"Local changes",files:"Project files",history:"Git log",compare:"Compare branches",operationLogs:"Operation logs",tools:"Repository tools",pullRequests:"Pull requests",stashes:"Stashes",branchHistory:"Branch history",branches:"Branches",runs:"Run configurations"}[page]||"Branches"}</h1></div>
          <LayoutControls layout={layout} setLayout={setLayout} theme={settings.theme} labels={{files:"Project files",changes:"Local changes",history:"Git log",branches:"Branches",stashes:"Stashes",tools:"Repository tools",pullRequests:"Pull requests",operationLogs:"Operation logs"}}/>
          {page==="changes"&&conflictCount>0&&<button className="stat conflict-stat" onClick={()=>openMerge(repo.changes.find(c=>c.conflict).path)}><CircleAlert size={14}/> {conflictCount} conflict{conflictCount!==1?"s":""}</button>}
        </div>
        {repo.inProgress&&<div className="operation-banner"><CircleAlert size={16}/> {repo.inProgress} in progress
          <button className="secondary" onClick={()=>confirmHistory("continue")}>Continue</button>
          <button className="secondary" onClick={()=>confirmHistory("abort")}>Abort</button></div>}
        {page==="changes"?<>
          <div className="changes-workspace" data-files-side={layout.filesSide} style={{"--files-width":layout.filesWidth+"px"}}>
            <PanelWindow id="changes-files" title="Changed files" className="files-panel">
              <div className="panel-title"><span>Changes</span><span className="count">{repo.loadingStatus?"…":filteredChanges.length}</span></div>
              <ChangeLists key={worktreeKey} groups={changelist.groups} active={activeChangelist} onActive={filterChangelist}
                onSave={renameChangelist} onRemove={deleteChangelist}/>
              <div className="scope-tabs"><button className={scope==="work"?"chosen":""} onClick={()=>selectScope("work")}>Unstaged <b>{repo.loadingStatus?"…":activeChangelist?filteredChanges.filter(c=>inScope(c,"work")).length:changedCount}</b></button><button className={scope==="staged"?"chosen":""} onClick={()=>selectScope("staged")}>Staged <b>{repo.loadingStatus?"…":activeChangelist?filteredChanges.filter(c=>inScope(c,"staged")).length:stagedCount}</b></button></div>
              <div className="file-list" ref={changeListRef}>{groups.length===0&&<div className="empty-list">{repo.loadingStatus?"Loading local changes…":`No ${scope} changes`}</div>}
                {pageGroups.map(([dir,files])=><div key={dir}><button className="folder-row" onClick={()=>setFolderClosed(f=>({...f,[dir]:!f[dir]}))}>
                  {folderClosed[dir]?<ChevronRight size={14}/>:<ChevronDown size={14}/>}<Folder size={15}/><span>{dir}</span></button>
                  {!folderClosed[dir]&&files.map(c=><div key={c.path} className={"file-row "+(selected===c.path?"selected ":"")+(c.conflict?"conflicted":"")}
                    onContextMenu={event=>showFileHistoryMenu(event,c.path)} onClick={()=>{setSelected(c.path);setScope(scope)}}>
                    <FileTypeIcon path={c.path}/><span className="file-name">{shortName(c.path)}</span>
                    {c.conflict?<button className="pencil-btn" title="Edit and resolve conflict" onClick={e=>{e.stopPropagation();openMerge(c.path)}}><Pencil size={15}/></button>:
                    <><span className={"file-status "+((c.work==="?"||c.index==="A")?"added":"")}>{c.work==="?"?"A":c.work!==" "?c.work:c.index}</span>
                    <button className="row-action" title={scope==="staged"?"Unstage file":"Stage file"} onClick={e=>{e.stopPropagation();operation(scope==="staged"?"unstage":"stage",c.path)}}>{scope==="staged"?<Minus size={14}/>:<Plus size={14}/>}</button></>}
                  </div>)}</div>)}
                {changePageCount>1&&<div className="change-pagination" aria-label="Change pages">
                  <button disabled={currentChangePage===0} onClick={()=>setChangePage(currentChangePage-1)}>Previous</button>
                  <span>{currentChangePage+1} / {changePageCount}</span>
                  <button disabled={currentChangePage+1===changePageCount} onClick={()=>setChangePage(currentChangePage+1)}>Next</button>
                </div>}
              </div>
              <div className="commit-box"><label htmlFor="commit-msg"><GitCommitHorizontal size={15}/> Commit message</label>
                <textarea id="commit-msg" placeholder="Describe your changes…" value={message} onChange={e=>setMessage(e.target.value)}/>
                <button className="primary commit-btn" disabled={busy||!message.trim()||!stagedCount||conflictCount>0} onClick={()=>operation("commit",message)}>
                  <Check size={16}/> {activeChangelist?"Commit all staged":"Commit"} {stagedCount?stagedCount+" file"+(stagedCount===1?"":"s"):""}
                </button>
                {(repo.demo||repo.branches.length>0||(!repo.branch&&!repo.loadingStatus))&&<div className="commit-extras"><button onClick={()=>confirmHistory("undo")}>Undo last</button><button onClick={()=>confirmHistory("amend")}>Amend</button></div>}
              </div>
            </PanelWindow>
            <ResizeHandle label="Resize changes panel" value={layout.filesWidth} min={155} max={520} direction={layout.filesSide==="left"?1:-1} onChange={filesWidth=>setLayout(l=>({...l,filesWidth}))}/>
            <PanelWindow id="changes-diff" title="Working tree diff" className="diff-panel">
              <div className="diff-head"><div className="diff-file"><FileTypeIcon path={selected} size={19}/><b>{shortName(selected)||"Diff viewer"}</b></div>
                <ReviewSteps label="File" index={reviewFileIndex} count={reviewFiles.length} shortcut={reviewShortcuts.file}
                  onStep={index=>setSelected(reviewFiles[index].path)}/>
                <div className="diff-controls"><button className={mode==="split"?"on":""} onClick={()=>setMode("split")}>Split</button><button className={mode==="inline"?"on":""} onClick={()=>setMode("inline")}>Inline</button></div></div>
              <div className="diff-path" onContextMenu={event=>showFileHistoryMenu(event,selected)}><span>{folderName(selected)||repo.name}</span><ChevronRight size={12}/><span>{shortName(selected)}</span>
                {selectedChange&&changelist.groups.length>0&&<select className="diff-stage" aria-label="Selected file changelist"
                  value={groupForFile(changelist,selected)} onChange={event=>{
                    const id=event.target.value;
                    updateChangelist(current=>assignGroup(current,selected,id));
                  }}>
                  <option value={unassignedGroup}>Unassigned</option>
                  {changelist.groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
                </select>}
                {!repo.demo&&selected&&<button className="diff-stage" onClick={()=>showFileHistory(selected)}>File history</button>}
                {selected&&<button className="diff-stage" aria-label="Bookmark diff" aria-pressed={isBookmarked(diffReference)}
                  onClick={()=>toggleBookmark(diffReference)}><Bookmark size={14} fill={isBookmarked(diffReference)?"currentColor":"none"}/></button>}
                {selected&&<button className="diff-stage" onClick={()=>showLocalComparison({path:selected})}>Compare text</button>}
                {selectedChange&&!selectedChange.conflict&&!content.tooLarge&&!content.binary&&!previewOverLineLimit&&(scope==="staged"?selectedChange.index==="M":selectedChange.work==="M")&&
                  <button className="diff-stage" onClick={openPartial}><SquarePen size={13}/> Select lines</button>}
                {selectedChange&&!selectedChange.conflict&&<button className="diff-stage" onClick={()=>operation(scope==="staged"?"unstage":"stage",selected)}>{scope==="staged"?<Minus size={13}/>:<Plus size={13}/>} {scope==="staged"?"Unstage":"Stage"}</button>}
              </div>
              {repo.loadingStatus?<div className="empty-diff">Loading local changes…</div>:selectedChange?.conflict?<div className="conflict-preview"><CircleAlert size={25}/><h3>Merge conflict</h3><p>This file needs manual resolution.</p><button className="primary" onClick={()=>openMerge(selected)}><Pencil size={15}/> Open merge editor</button></div>:
              <ReviewScroll key={JSON.stringify([repo.path,selected,scope,mode])}
                identity={[repo.path,selected,scope,mode]} ready={!!(content.original||content.modified||content.binary||content.tooLarge)}
                initialPosition={diffLocation?.path===selected&&diffLocation.scope===scope?diffLocation:null}
                onPosition={position=>rememberLocationPosition(diffReference,position)}>
                {mode==="split"&&<div className="diff-labels"><span> {scope==="staged"?"HEAD":"Index"} <small>Original</small></span><span>{scope==="staged"?"Index":"Working tree"} <small>Modified</small></span></div>}
                <DiffView content={content} mode={mode}/></ReviewScroll>}
            </PanelWindow>
          </div>
        </>:page==="runs"?null:page==="files"?<ProjectFiles key={repo.demo?"demo":repo.path} repo={repo} theme={settings.theme} settings={settings}
          onLocation={rememberLocation} onLocationPosition={rememberLocationPosition}
          onCompare={showLocalComparison}
          fileJump={fileJump?.worktree===repo.path&&fileJump.branch===repo.branch?fileJump:null}
          onFileHistory={showFileHistory} onFileHistoryMenu={showFileHistoryMenu} onBookmark={toggleBookmark} isBookmarked={isBookmarked}
          onPackageOpen={openPackage} onRunScript={runEditorScript}
          runningPackageScripts={packageInfo?.worktree===repo.path?packageRuns.filter(r=>r.path===repo.path&&r.packagePath===packageInfo.path).map(r=>r.script):[]}
          runningPackagePath={packageInfo?.path}
          searchOpen={fileSearchOpen} onSearchOpen={setFileSearchOpen}
          drafts={fileDrafts.drafts} draftCount={fileDrafts.count} updateDraft={fileDrafts.update} onSaved={()=>refreshAfterWrite().catch(e=>flash(String(e)))}
          onClose={()=>workspaceAction("closeFiles")}/>:page==="operationLogs"?<OperationConsoleTabs><OperationLogs/></OperationConsoleTabs>:page==="pullRequests"?<PullRequests repo={repo} settings={settings}/>:page==="tools"?<RepositoryTools key={repo.path} repo={repo} onOpen={path=>openRepo(path,undefined,repo.path)} onChanged={refreshAfterWrite}
          initialTab={toolsTab} onAddRemote={()=>setDialog("remote")} onRemoteAction={async(action,name,url)=>{await request(repo.path,action,name,url);if(action==="remote_fetch")await refreshAfterWrite();else await openRepo(repo.path);}}/>:page==="stashes"?<StashManager repo={repo} onChanged={refreshAfterWrite} createRequest={stashCreateRequest} onCreateRequestHandled={()=>setStashCreateRequest(0)}/>:page==="history"?
          <HistoryConsoleTabs key={repo.path} repo={repo}>{logReference?<BranchHistory key={JSON.stringify([repo.path,logReference.kind,logReference.name])} repo={repo}
            branch={logReference.name} kind={logReference.kind} onShowAll={()=>setLogFilter(null)}
            renderLog={renderHistoryLog} renderDiff={renderHistoryDiff} onAction={confirmHistory}/>:
          <CommitHistoryLayout key={repo.path} repo={repo} title="All branches" entries={log} selected={historySelected}
            onSelect={setHistorySelected} more={historyMore&&!repo.demo} busy={historyLoading} onLoadMore={loadHistoryPage}
            renderLog={renderHistoryLog} renderDiff={renderHistoryDiff} onAction={confirmHistory}/>}</HistoryConsoleTabs>:
        page==="branchHistory"?<BranchHistory key={JSON.stringify([repo.path,branchHistory])} repo={repo} branch={branchHistory}
          renderLog={renderHistoryLog} renderDiff={renderHistoryDiff} onBack={()=>setPage("branches")} onAction={confirmHistory}/>:
        page==="compare"?<section className="full-page"><p className="revision-context">{repo.branch} → {compareTarget}</p>
          <button className="secondary back-branches" onClick={()=>setPage("branches")}>Back to branches</button>
          <RevisionInspector repo={repo} base={repo.branch} target={compareTarget} renderDiff={c=><DiffView content={c} mode="split"/>}/></section>:
        <section className="branch-workspace">
          <div className="branch-workspace-tools">
            <button className="primary" disabled={busy||!!repo.inProgress} onClick={()=>setCreateBranchOpen(true)}><Plus size={15}/> Create branch</button>
            <button className="secondary" disabled={repo.demo||busy||!!repo.inProgress} onClick={()=>setRebaseOpen(true)}>Interactive rebase</button>
          </div>
          {selectedReference?<BranchHistory key={repo.path+":"+selectedReference.kind+":"+selectedReference.name}
            repo={repo} branch={selectedReference.name} kind={selectedReference.kind}
            renderLog={renderHistoryLog} renderDiff={renderHistoryDiff} onAction={confirmHistory}/>:
            <p className="branch-empty">No local branches</p>}
        </section>}
        {terminalOpened&&<Suspense fallback={<div>Loading terminal…</div>}><TerminalPanel repo={repo} visible={!home&&terminalVisible} openRequest={terminalRequest} onHide={()=>setTerminalVisible(false)}
          scriptRequest={scriptRequest} controller={terminalController} onSessionsChange={setPackageSessions}
          onScriptStarted={rememberScript}/></Suspense>}
      </main>
    </div>
    <footer className="statusbar"><span><GitBranch size={14}/> {repo.branch||"Detached HEAD"}</span><span className="status-sep"/>
      {repo.loadingStatus?<span>Sync status not loaded</span>:getSyncStatus(repo).state==="tracking"?<><span><ArrowUpFromLine size={13}/> {getSyncStatus(repo).ahead} ahead</span><span><ArrowDownToLine size={13}/> {getSyncStatus(repo).behind} behind</span></>:
        <span title={getSyncStatus(repo).message}>{syncLabel(getSyncStatus(repo))}</span>}
      {autoFetchInFlight.current.has(repo.path)?<span role="status"><CloudDownload size={13}/> Fetching…</span>:
        fetchMs>0&&!repo.demo&&<span title={fetchStatus?.path===repo.path?(fetchStatus.error||new Date(fetchStatus.time).toLocaleString()):"Automatic fetch enabled"}><CloudDownload size={13}/> {fetchStatus?.path===repo.path&&fetchStatus.error?"Auto-fetch failed":"Auto-fetch on"}</span>}
      {terminalOpened&&!terminalVisible&&!repo.demo&&<button className="statusbar-terminal" title="Open terminal" aria-label="Open terminal"
        onClick={()=>{setTerminalVisible(true);setTerminalRequest(n=>n+1);}}><Terminal size={14}/> Terminal</button>}
      {profileRunning+packageRuns.length>0&&<button className="statusbar-terminal" onClick={()=>setPage("runs")}>
        {profileRunning+packageRuns.length} running
      </button>}
      <button className="statusbar-terminal" title="Previous location" aria-label="Previous location" disabled={locationContext.index<1}
        onClick={()=>travelLocation(-1)}><ChevronLeft size={14}/></button>
      <button className="statusbar-terminal" title="Recent locations (Ctrl+E)" onClick={()=>showRecentLocations()}>Recent</button>
      <button className="statusbar-terminal" title="Next location" aria-label="Next location" disabled={locationContext.index>=locationContext.stack.length-1}
        onClick={()=>travelLocation(1)}><ChevronRight size={14}/></button>
      <button className="statusbar-terminal" title="Bookmarks" aria-label="Bookmarks" onClick={()=>showRecentLocations("bookmarks")}><Bookmark size={14}/></button>
      <TaskStatus/><span className="push-right"><ShieldCheck size={14}/> {repo.demo?"Demo mode":"Local Git"}</span></footer>
    </div>}
    <RunProfiles repo={repo} visible={!home&&page==="runs"} onClose={()=>setPage("changes")}
      onRunningChange={setProfileRunning} packageSessions={packageSessions} terminalController={terminalController} controller={runProfileController}
      onShowTerminal={()=>{setPage("changes");setTerminalVisible(true);}}/>
    {projectToRemove&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-label="Remove project">
      <h2>Remove project</h2><p>Remove <b>{projectToRemove.name}</b> from Branchdesk? Its files and Git repository will remain on disk.</p>
      <div><button className="secondary" onClick={()=>setProjectToRemove(null)}>Cancel</button>
        <button className="primary" disabled={busy||!!opening} onClick={()=>disconnectProject(projectToRemove)}>Remove project</button></div>
    </section></div>}
    {pendingMerge&&<div className="overlay"><section className="confirm-dialog" role="dialog" aria-modal="true"><h2>Merge branch</h2><p>Merge <b>{pendingMerge}</b> into <b>{repo.branch}</b>? Git may create a merge commit or report conflicts.</p><div><button className="secondary" onClick={()=>setPendingMerge("")}>Cancel</button><button className="primary" onClick={()=>{const b=pendingMerge;setPendingMerge("");if(repo.demo){flash("Merge is available in a local repository.");return;}operation("merge",b).then(()=>setPage("changes"));}}><GitMerge size={15}/> Merge</button></div></section></div>}
    {branchMenu&&<BranchContextMenu key={repo.path+":"+branchMenu.kind+":"+branchMenu.branch} menu={branchMenu} repo={repo} busy={busy}
      theme={settings.theme} onClose={closeBranchMenu} onAction={branchAction}/>}
    {branchDialog?.id==="push"?<PushReviewDialog key={repo.path+":"+branchDialog.branch} repo={repo}
      branch={branchDialog.branch} renderDiff={renderHistoryDiff} onClose={()=>setBranchDialog(null)}
      onDone={async result=>{if(!repo.demo){try{await refreshAfterWrite();}catch(e){flash("Push completed. Refresh failed: "+String(e));return;}}flash(result?.warning||"Push completed");}}/>:
    branchDialog&&<BranchActionDialog key={branchDialog.id+":"+branchDialog.branch} action={branchDialog.id}
      branch={branchDialog.branch} info={branchDialog.info} repo={repo} onClose={()=>setBranchDialog(null)}
      onRefresh={()=>refreshAfterWrite()} onDone={async()=>{
        try{await refreshAfterWrite();flash("Branch operation completed");}
        catch(e){flash("Operation completed. Refresh failed: "+String(e));}
      }}/>}
    {createBranchOpen&&<CreateBranchDialog onClose={()=>setCreateBranchOpen(false)} onCreate={createBranch}/>}
    {rebaseOpen&&<RebaseDialog repo={repo} onClose={()=>setRebaseOpen(false)} onChanged={async()=>{await refreshAfterWrite();setPage("changes");}}/>}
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
    {dialog==="workspaces"&&<ManageWorkspaces workspace={workspace} initialGroup={workspaceToManage} sync={workspaceSync}
      onSave={draft=>setWorkspace(current=>saveCustomWorkspace(current,draft))}
      onRemove={id=>setWorkspace(current=>removeCustomWorkspace(current,id))}
      onOpen={openWorkspace} onClose={()=>setDialog("")}/>}
    {(dialog==="connect"||dialog==="remote")&&<ConnectDialog repo={repo} initialTab={dialog==="remote"?"remote":"clone"} onClose={()=>setDialog("")} onOpen={p=>p?openRepo(p):chooseRepo()} onAddRemote={addRemote} onLogs={()=>{setDialog("");setPage("operationLogs");}}/>}
    {merge&&<Suspense fallback={<div className="overlay">Loading merge editor…</div>}><MergeEditor key={merge.path} file={merge.path} data={merge.data} busy={busy} conflictCount={conflictCount} onNext={()=>{const files=repo.changes.filter(c=>c.conflict);const i=files.findIndex(c=>c.path===merge.path);openMerge(files[(i+1)%files.length].path);}} onClose={()=>setMerge(null)} onSave={saveMerge}/></Suspense>}
    {partial&&<PartialStaging {...partial} busy={busy} onClose={()=>setPartial(null)} onApply={applyPartial}/>}
    {fileHistoryMenu&&<div className="palette-overlay file-history-menu" onMouseDown={()=>setFileHistoryMenu(null)}>
      <div className="dropdown" style={{position:"fixed",left:fileHistoryMenu.x,top:fileHistoryMenu.y}} onMouseDown={event=>event.stopPropagation()}>
        {!repo.demo&&<button autoFocus onClick={()=>showFileHistory(fileHistoryMenu.path,historyFocus.current)}
          onKeyDown={event=>{if(event.key==="Escape"){setFileHistoryMenu(null);historyFocus.current?.focus();}}}>File history</button>}
        <button autoFocus={repo.demo} onClick={()=>{
          const {kind,path}=fileHistoryMenu;
          toggleBookmark(kind==="file"?{kind,path}:{...diffReference,path});
          setFileHistoryMenu(null);
          historyFocus.current?.focus();
        }} onKeyDown={event=>{if(event.key==="Escape"){setFileHistoryMenu(null);historyFocus.current?.focus();}}}>Toggle bookmark</button>
      </div>
    </div>}
    {fileHistory?.worktree===repo.path&&fileHistory.branch===repo.branch&&!home&&
      <FileHistory key={JSON.stringify([fileHistory.path,fileHistory.restore?.revision])} repo={repo} path={fileHistory.path}
        restore={fileHistory.restore} onClose={closeFileHistory} renderDiff={renderHistoryDiff}
        onBookmark={toggleBookmark} isBookmarked={isBookmarked}
        onLocation={rememberLocation} onLocationPosition={rememberLocationPosition}/>}
    {locationsOpen&&!home&&(locationsOpen==="bookmarks"?
      <RecentLocations key="bookmarks" entries={savedBookmarks} onSelect={openBookmark} onClose={closeRecentLocations} error={bookmarkError}
        manage={{keyFor:bookmarkKey,
          rename:(item,label)=>setBookmarks(all=>editBookmark(all,worktreeKey,item,"rename",label)),
          remove:item=>setBookmarks(all=>editBookmark(all,worktreeKey,item,"remove"))}}/>:
      <RecentLocations entries={locationContext.recent} onSelect={location=>openLocation(location)} onClose={closeRecentLocations}/>)}
    {localComparison?.worktree===repo.path&&localComparison.branch===repo.branch&&!home&&
      <LocalComparison repo={repo} initial={localComparison} onClose={closeLocalComparison}
        renderDiff={(content,mode)=><DiffView content={content} mode={mode}/>}/>}
    {findFiles?.path===repo.path&&findFiles.branch===repo.branch&&!home&&
      <FindInFiles repo={repo} onSelect={revealFileMatch} onClose={closeFindInFiles}/>}
    {runAnything?.path===repo.path&&runAnything.branch===repo.branch&&!home&&
      <RunAnything repo={repo} load={loadRunCatalog} onRun={confirmRunSuggestion} onClose={closeRunAnything}/>}
    {palette&&<div className="palette-overlay" onMouseDown={()=>setPalette(false)}><div className="palette" onMouseDown={e=>e.stopPropagation()}>
      <div><Search size={18}/><input autoFocus placeholder="Search actions…" value={query} onChange={e=>setQuery(e.target.value)}/><kbd>Esc</kbd></div>
      {actions.filter(([n])=>n.toLowerCase().includes(query.toLowerCase())).map(([n,fn])=><button key={n} onClick={()=>{setPalette(false);fn()}}>{n}<ArrowRight size={14}/></button>)}</div></div>}
  </div>;
}
function renderHistoryLog(entries,selected,onSelect,onContextMenu,secondary){
  return <LogTable log={entries} selected={selected} secondary={secondary} onSelect={onSelect} onContextMenu={onContextMenu} virtual/>;
}
function renderHistoryDiff(content){
  return <DiffView content={content} mode="split"/>;
}

function LogTable({log,selected,secondary,onSelect,onContextMenu,virtual=false}) {
  const graph=useMemo(()=>layoutGraph(log),[log]);
  const colors=["#ad91ff","#58bdb1","#df9c6a","#7baef4","#e78ba9"];
  const viewport=useRef(null),pendingFocus=useRef(null);
  const [range,setRange]=useState([0,40]);
  React.useLayoutEffect(()=>{
    const element=viewport.current;
    if(!virtual||!element)return;
    function update(){
      const start=Math.max(0,Math.floor(element.scrollTop/28)-8);
      const end=Math.min(log.length,Math.ceil((element.scrollTop+element.clientHeight)/28)+8);
      setRange(old=>old[0]===start&&old[1]===end?old:[start,end]);
    }
    update();
    const observer=new ResizeObserver(update);observer.observe(element);
    element.addEventListener("scroll",update);
    return ()=>{observer.disconnect();element.removeEventListener("scroll",update);};
  },[virtual,log.length]);
  React.useLayoutEffect(()=>{if(viewport.current)viewport.current.scrollTop=0;},[log[0]?.hash]);
  React.useLayoutEffect(()=>{
    if(selected<0)return;
    const element=viewport.current;
    const top=selected*28;
    if(top<element.scrollTop)element.scrollTop=top;
    else if(top+28>element.scrollTop+element.clientHeight)element.scrollTop=top+28-element.clientHeight;
  },[selected,log[0]?.hash]);
  React.useLayoutEffect(()=>{
    if(pendingFocus.current===null)return;
    const button=viewport.current?.querySelector(`[data-log-index="${pendingFocus.current}"]`);
    if(button){button.focus({preventScroll:true});pendingFocus.current=null;}
  },[range]);
  function navigate(event,index){
    if(!virtual||!['ArrowUp','ArrowDown'].includes(event.key))return;
    const next=index+(event.key==='ArrowDown'?1:-1);
    if(next<0||next>=log.length)return;
    event.preventDefault();onSelect(next,event);
    const element=viewport.current;
    if(next<range[0]||next>=range[1]){
      pendingFocus.current=next;element.scrollTop=next*28;
      const start=Math.max(0,next-8),end=Math.min(log.length,next+Math.ceil(element.clientHeight/28)+8);
      setRange([start,end]);
    }else element.querySelector(`[data-log-index="${next}"]`)?.focus();
  }
  const [start,end]=virtual?range:[0,log.length];
  const items=log.slice(start,end).map((c,offset)=>{
      const i=start+offset;
      const g=graph[i], width=Math.max(35,g.width*13+12);
      return <button key={c.hash+i} data-log-index={i} aria-pressed={selected===i||secondary===i} style={virtual?{position:"absolute",top:i*28,left:0}:undefined}
        className={"log-row "+(selected===i||secondary===i?"log-selected":"")} onKeyDown={e=>navigate(e,i)} onClick={e=>onSelect(i,e)}
        onContextMenu={e=>onContextMenu?.(e,i)}>
        <span className="graph" style={{width}}><svg width={width} height="28">
          {g.edges.map((e,k)=><path key={k} d={`M${12+e.from*13} 0 C${12+e.from*13} 14 ${12+e.to*13} 14 ${12+e.to*13} 28`} fill="none" stroke={colors[e.color%colors.length]} strokeWidth="2"/>)}
          <circle cx={12+g.lane*13} cy="14" r="4.5" fill={colors[g.lane%colors.length]} stroke="#25232e" strokeWidth="2"/>
        </svg></span>
        <span className="log-subject">{c.subject}</span>
        <span className="log-ref-badges">{(c.refs||"").split(", ").filter(Boolean).map(ref=>{
          const current=ref.startsWith("HEAD"),tag=ref.includes("refs/tags/"),remote=ref.includes("refs/remotes/");
          const Icon=current?House:tag?Tag:remote?Cloud:GitBranch;
          const label=ref.replace("HEAD -> ","").replace("tag: ","").replace(/^refs\/(heads|remotes|tags)\//,"");
          return <span key={ref} title={ref} className={current?"current":""}><Icon size={12}/>{label}</span>;
        })}</span><span className="log-author">{c.author}</span><span className="log-date" title={c.date}>{formatCommitDate(c.date)}</span><code>{c.hash.slice(0,7)}</code>
      </button>;
    });
  const list=<div ref={viewport} className={"log-table"+(virtual?" history-virtual":"")} aria-label="Commit history">
    {log.length===0&&<div className="empty-list">No commits yet</div>}
    {virtual?<div style={{position:"relative",height:log.length*28}}>{items}</div>:items}
  </div>;
  return <PanelWindow as="div" id="commit-history" title="Commit history" className="history-list-window">{list}</PanelWindow>;
}
createRoot(document.getElementById("root")).render(<App/>);
