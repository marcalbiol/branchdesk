import "./workspace-toolbar.css";
import React, {useEffect, useRef} from "react";
import {
  ArrowDownToLine, ArrowUpFromLine, CloudDownload, GitBranch, GitCommitHorizontal,
  History, Layers3, FolderOpen, RefreshCw, ListPlus, ListMinus, MoreHorizontal,
  Settings2, CircleHelp, Wrench, Terminal
} from "lucide-react";

export default function WorkspaceToolbar({repo, busy, stagedCount, changedCount, conflictCount, onAction}) {
  const more = useRef(null);
  useEffect(()=>{
    const close = e => {
      if(e.type==="keydown" ? e.key==="Escape" : !more.current?.contains(e.target))
        if(more.current) more.current.open=false;
    };
    document.addEventListener("pointerdown",close);
    document.addEventListener("keydown",close);
    return ()=>{
      document.removeEventListener("pointerdown",close);
      document.removeEventListener("keydown",close);
    };
  },[]);
  const main=[
    ["commit","Commit",GitCommitHorizontal,false,"Review staged changes and enter a message"],
    ["branches","Manage branches",GitBranch,false,"Create, compare, or switch branches"],
    ["history","Browse history",History,false,"Inspect commit history"],
    ["stashes","Manage stashes",Layers3,false,"Save and restore uncommitted changes"],
    ["terminal","Terminal",Terminal,repo.demo,"Open a terminal in the active project"],
  ];
  const sync=[
    ["fetch","Fetch",CloudDownload,busy,"Download remote references"],
    ["pull","Pull",ArrowDownToLine,busy,"Fast-forward the current branch"],
    ["push","Push",ArrowUpFromLine,busy,"Push the current branch"],
  ];
  const extra=[
    ["open","Open repository",FolderOpen,busy,"Open a local repository"],
    ["refresh","Refresh",RefreshCw,busy,"Refresh repository status"],
    ["stage_all","Stage all changes",ListPlus,busy||!changedCount||!!conflictCount,"Stage all working tree changes"],
    ["unstage_all","Unstage all",ListMinus,busy||!stagedCount||!!conflictCount,"Keep changes in the working tree"],
    ["tools","Repository tools",Wrench,false,"Manage worktrees, tags, reflog and blame"],
    ["settings","Settings",Settings2,false,"Open preferences"],
    ["help","Action guide",CircleHelp,false,"See available actions"],
  ];
  const button=([id,label,Icon,disabled,description])=>
    <button key={id} className={"workspace-action "+(id==="commit"?"action-primary":"")}
      disabled={disabled} title={description} onClick={()=>onAction(id)}>
      <Icon size={16}/><span>{label}</span>
    </button>;
  return <nav className="workspace-actions" aria-label="Git actions">
    <div className="action-group">{main.map(button)}</div>
    <span className="action-divider"/>
    <div className="action-group">{sync.map(button)}</div>
    <div className="action-spacer"/>
    <details className="action-more" ref={more}>
      <summary title="More Git actions" aria-label="More Git actions"><MoreHorizontal size={19}/><span>More</span></summary>
      <div className="action-menu">{extra.map(([id,label,Icon,disabled,description])=>
        <button key={id} disabled={disabled} title={description} onClick={()=>{more.current.open=false;onAction(id);}}>
          <Icon size={16}/><span>{label}<small>{description}</small></span>
        </button>)}</div>
    </details>
  </nav>;
}

export function NextAction({conflicts, staged, changed, onAction}) {
  const [label,action,description]=conflicts
    ? ["Resolve conflict","resolve","Resolve conflicts before committing."]
    : staged ? ["Review commit","commit","Staged changes are ready for review."]
    : changed ? ["Review changes","changes","Select files or lines to prepare a commit."]
    : ["View history","history","Your working tree is clean."];
  return <div className="next-action">
    <span>{description}</span>
    <button onClick={()=>onAction(action)}>{label}</button>
  </div>;
}
