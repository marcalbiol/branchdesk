import "./workspace-toolbar.css";
import {getSyncStatus,syncLabel} from "./syncStatus";
import {toolbarLevel} from "./toolbarWidth.js";
import React, {useEffect, useRef, useState} from "react";
import {
  ArrowDownToLine, ArrowUpFromLine, Archive, CloudDownload, GitBranchPlus,
  GitCommitHorizontal, GitCompare, GitFork, GitMerge, ListPlus, ListMinus, MoreHorizontal, Plus,
  RefreshCw, RotateCcw, Terminal
} from "lucide-react";

function useToolbarWidth() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return width;
}

export default function WorkspaceToolbar({repo, page, busy, stagedCount, changedCount, conflictCount, onAction, onAddRemote, onManageRemotes}) {
  const more = useRef(null);
  const width = useToolbarWidth();
  const sync=getSyncStatus(repo);
  const aheadCount=sync.state==="tracking"?sync.ahead:0;
  const behindCount=sync.state==="tracking"?sync.behind:0;
  useEffect(() => {
    const close = e => {
      if (e.type === "keydown" ? e.key === "Escape" : !more.current?.contains(e.target))
        if (more.current) more.current.open = false;
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", close);
    };
  }, []);

  const groups = [
    [
      ["commit", "Commit", GitCommitHorizontal, false, "Review staged changes and enter a message", -1],
      ["stage_all", "Stage all changes", ListPlus, busy || !changedCount || !!conflictCount, "Stage all working tree changes", 0],
      ["unstage_all", "Unstage all", ListMinus, busy || !stagedCount || !!conflictCount, "Keep staged changes in the working tree", 2],
      ["create_stash", "Stash changes", Archive, busy || !(changedCount || stagedCount) || !!conflictCount, "Save current changes in a stash", 1],
      ["new_branch", "New branch", GitBranchPlus, busy, "Create a local branch", 1]
    ],
    [
      ["fetch", "Fetch", CloudDownload, busy, "Download remote references", 0],
      ["pull", "Pull", ArrowDownToLine, busy, "Fast-forward the current branch", 0],
      ["push", "Push", ArrowUpFromLine, busy, "Push the current branch", 0],
      ["terminal", "Terminal", Terminal, repo.demo, "Open the project terminal", 2]
    ]
  ];
  const level = toolbarLevel(width);
  const logView=page==="history";
  const changesView=page==="changes";
  const eligible=groups.map(group=>group.filter(([id])=>!logView||id!=="new_branch"));
  const contextual=new Set(["stage_all","unstage_all","create_stash","new_branch"]);
  const show=([id,,,,,atLevel])=>atLevel<=level&&(changesView||!contextual.has(id));
  const visible = eligible.map(group => group.filter(show));
  const overflow = eligible.flat().filter(item => !show(item));
  const extra = [
    ["refresh", "Refresh", RefreshCw, busy, "Refresh repository status"],
    ["compare", "Compare branch", GitCompare, busy || !repo.branches.some(b => b !== repo.branch), "Compare another branch with the current branch"],
    ...(!logView?[["rebase", "Interactive rebase", RotateCcw, repo.demo || busy || !!repo.inProgress, "Preview and edit a rebase plan"]]:[]),
    ["resolve", "Resolve conflict", GitMerge, busy || !conflictCount, "Open the next conflicted file"]
  ];
  const button = ([id, label, Icon, disabled, description]) => {
    const pending = id === "push" ? aheadCount : id === "pull" ? behindCount : 0;
    const actionDescription = pending
      ? `${description} · ${pending} ${pending === 1 ? "commit" : "commits"} pending`
      : description;
    return <button key={id} className={"workspace-action " + (id === "commit" ? "action-primary" : "")}
      disabled={disabled} title={actionDescription}
      aria-label={pending ? `${label}, ${pending} ${pending === 1 ? "commit" : "commits"} pending` : undefined}
      onClick={() => onAction(id)}>
      <Icon size={16}/><span>{label}</span>
      {!!pending && <span className={`action-count action-count-${id}`} aria-hidden="true">{pending > 99 ? "99+" : pending}</span>}
    </button>;
  };
  function run(id, arg) {
    if (more.current) more.current.open = false;
    onAction(id, arg);
  }
  return <nav className="workspace-actions" aria-label="Git actions">
    {visible.filter(group => group.length).map((group, i) =>
      <React.Fragment key={i}>
        {i > 0 && <span className="action-divider"/>}
        <div className="action-group">{group.map(button)}</div>
      </React.Fragment>)}
    <div className="action-spacer"/>
    {syncLabel(sync)&&<span className="sync-status" role="status" title={sync.message||syncLabel(sync)}>{syncLabel(sync)}</span>}
    {!repo.demo&&<button className="workspace-action remote-action"
      title={repo.remoteDetails?.length ? "Manage repository remotes" : "Link this project to a remote repository"}
      onClick={repo.remoteDetails?.length ? onManageRemotes : onAddRemote}>
      {repo.remoteDetails?.length ? <GitFork size={16}/> : <Plus size={16}/>}
      <span>{repo.remoteDetails?.length ? "Remotes" : "Add remote"}</span>
    </button>}
    <details className="action-more" ref={more}>
      <summary title="More Git actions" aria-label="More Git actions"><MoreHorizontal size={19}/><span>More</span></summary>
      <div className="action-menu">
        {[...overflow, ...extra].map(([id, label, Icon, disabled, description]) => id === "compare"
          ? <label className="action-compare" key={id}><GitCompare size={16}/><span>{label}<small>{description}</small></span>
              <select aria-label="Compare branch" disabled={disabled} value="" onChange={e => run(id, e.target.value)}>
                <option value="">Select…</option>
                {repo.branches.filter(b => b !== repo.branch).map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
          : <button key={id} disabled={disabled} title={description} onClick={() => run(id)}>
              <Icon size={16}/><span>{label}<small>{description}</small></span>
            </button>)}
      </div>
    </details>
  </nav>;
}

export function NextAction({conflicts, staged, changed, onAction}) {
  const [label, action, description] = conflicts
    ? ["Resolve conflict", "resolve", "Resolve conflicts before committing."]
    : staged ? ["Review commit", "commit", "Staged changes are ready for review."]
    : changed ? ["Review changes", "changes", "Select files or lines to prepare a commit."]
    : ["View history", "history", "Your working tree is clean."];
  return <div className="next-action">
    <span>{description}</span>
    <button onClick={() => onAction(action)}>{label}</button>
  </div>;
}
