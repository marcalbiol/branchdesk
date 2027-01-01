import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {GitBranch,History,Copy,ArrowRightLeft,GitMerge,ArrowUpFromLine,ArrowDownToLine,FolderPlus,Tag,Pencil,Trash2,GitCommitHorizontal,RotateCcw} from "lucide-react";
import {request} from "./api";

export default function BranchContextMenu({menu,repo,busy,theme,onClose,onAction}) {
  const [info,setInfo]=useState(null),[error,setError]=useState("");
  const [position,setPosition]=useState({left:menu.x,top:menu.y});
  const root=useRef(null);
  useEffect(()=>{
    let live=true;
    if(menu.kind&&menu.kind!=="branch")return;
    if(repo.demo){setInfo({current:repo.branch===menu.branch,remotes:[],remoteBranches:[]});return;}
    request(repo.path,"branch_info",menu.branch).then(i=>{if(live)setInfo(i);})
      .catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;};
  },[repo.path,repo.demo,menu.branch,menu.kind]);
  useLayoutEffect(()=>{
    const el=root.current;if(!el)return;
    const rect=el.getBoundingClientRect();
    setPosition({left:Math.max(4,Math.min(menu.x,window.innerWidth-rect.width-4)),
      top:Math.max(4,Math.min(menu.y,window.innerHeight-rect.height-4))});
    if(!el.contains(document.activeElement))el.querySelector("button:not(:disabled)")?.focus();
  },[menu.x,menu.y,info,error]);
  useEffect(()=>{
    const outside=e=>{if(!root.current?.contains(e.target))onClose();};
    const resize=()=>onClose();
    document.addEventListener("pointerdown",outside,true);
    window.addEventListener("resize",resize);
    return()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("resize",resize);};
  },[onClose]);
  const current=repo.branch===menu.branch;
  const elsewhere=!current&&!!info?.checkedOut;
  const mutate=busy||repo.demo||!!repo.inProgress;
  const groups=menu.kind&&menu.kind!=="branch"?[
    ["View",[[History,"View reference history","history",false],[Copy,"Copy reference name","copy",false]]]
  ]:[
    ["View",[[History,"View branch history","history",false],[ArrowRightLeft,"Compare with current","compare",current||!repo.branch],[Copy,"Copy branch name","copy",false]]],
    ["Local branch",[[GitBranch,elsewhere?"Open existing worktree":"Checkout",elsewhere?"open_worktree":"checkout",
      current||busy||!!repo.inProgress||(!repo.demo&&!info)||(elsewhere&&!info?.worktreePath)],
      [FolderPlus,"Create branch from here","create",mutate],[Pencil,"Rename branch","rename",mutate],
      [Tag,"Create tag here","tag",mutate],[FolderPlus,"Add worktree","worktree",mutate||!!info?.checkedOut],
      [Trash2,"Delete branch","delete",mutate||current||!!info?.checkedOut],
      [Trash2,"Force delete branch","force_delete",mutate||current||!!info?.checkedOut]]],
    ["Integrate into current",[[GitMerge,"Merge into current","merge",mutate||current||!repo.branch],
      [GitBranch,"Rebase current onto this branch","rebase",mutate||current||!repo.branch],
      [RotateCcw,"Reset current to this branch","reset",mutate||current||!repo.branch],
      [GitCommitHorizontal,"Cherry-pick tip into current","cherry_pick",mutate||current||!repo.branch],
      [RotateCcw,"Revert tip on current","revert",mutate||!repo.branch],
      [GitMerge,"Checkout and merge current into this branch","merge_current",mutate||current||!!info?.checkedOut||!repo.branch],
      [GitBranch,"Checkout and rebase this branch onto current","rebase_onto_current",mutate||current||!!info?.checkedOut||!repo.branch]]],
    ["Remote",[[ArrowUpFromLine,info?.upstream?"Push branch…":"Publish / push branch…","push",mutate||!info?.remotes?.length],
      [ArrowDownToLine,"Pull (fast-forward only)","pull",mutate||!current||!info?.upstream||!info?.remote],
      [ArrowDownToLine,"Fetch remote branch…","fetch",mutate||!info?.remotes?.length],
      [GitBranch,"Set upstream…","upstream",mutate||!info?.remoteBranches?.length],
      [GitBranch,"Remove upstream","unset_upstream",mutate||!info?.upstream],
      [Trash2,"Delete remote branch…","remote_delete",mutate||!info?.remotes?.length]]]
  ];
  function keys(e) {
    const buttons=[...root.current.querySelectorAll("button:not(:disabled)")];
    const i=buttons.indexOf(document.activeElement);
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();onClose(true);}
    else if(e.key==="Tab"){onClose();}
    else if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){
      e.preventDefault();
      const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:(i+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
      buttons[next]?.focus();
    }
  }
  return createPortal(<div ref={root} className="branch-context dropdown" data-theme={theme}
    role="menu" aria-label={"Branch actions for "+menu.branch} style={position} onKeyDown={keys}
    onContextMenu={e=>e.preventDefault()}>
    <div className="branch-context-title"><GitBranch size={15}/><b>{menu.branch}</b></div>
    {groups.map(([label,items])=><div key={label} role="group" aria-label={label} className="branch-context-group">
      <div className="branch-context-label">{label}</div>
      {items.map(([Icon,title,id,disabled])=><button key={id} role="menuitem" disabled={disabled}
        className={id.includes("delete")?"danger-action":""}
        title={id==="open_worktree"?info?.worktreePath:undefined}
        onClick={()=>onAction(id,menu.branch,info,menu.kind||"branch")}><Icon size={15}/><span>{title}</span></button>)}
    </div>)}
    {error&&<div role="alert" className="branch-context-label">{error}</div>}
  </div>,document.body);
}
