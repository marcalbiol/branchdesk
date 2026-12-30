import React,{useRef,useState} from "react";
import {Scaling} from "lucide-react";
import {readStored,writeStored} from "./workspace";

const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));

export default function PanelWindow({id,title,as:Tag="section",className="",children,dockAxis,dockEdge="end",style,visible=true,...props}){
  const [dockSize,setDockSize]=useState(()=>{
    const saved=readStored("branchdesk.panel."+id,{});
    return Number.isFinite(saved?.dockSize)?saved.dockSize:null;
  });
  const gesture=useRef(null),root=useRef(null);
  function start(event){
    if(event.button!==0||!dockAxis)return;
    event.preventDefault();event.stopPropagation();
    const size=dockSize||(dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight);
    gesture.current={x:event.clientX,y:event.clientY,size};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event){
    const active=gesture.current;
    if(!active)return;
    const delta=dockAxis==="x"?event.clientX-active.x:event.clientY-active.y;
    const max=dockAxis==="x"?window.innerWidth*.7:window.innerHeight*.8;
    const next=clamp(active.size+delta*(dockEdge==="start"?-1:1),dockAxis==="x"?155:100,max);
    active.current=next;
    setDockSize(next);
  }
  function end(){
    if(!gesture.current)return;
    const active=gesture.current;
    gesture.current=null;
    const size=active.current||dockSize||(dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight);
    writeStored("branchdesk.panel."+id,{dockSize:size});
  }
  function key(event){
    if(!dockAxis||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const delta=dockAxis==="x"?(event.key==="ArrowRight"?16:event.key==="ArrowLeft"?-16:0):(event.key==="ArrowDown"?16:event.key==="ArrowUp"?-16:0);
    const current=dockSize||(dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight);
    const max=dockAxis==="x"?window.innerWidth*.7:window.innerHeight*.8;
    const next=clamp(current+delta*(dockEdge==="start"?-1:1),dockAxis==="x"?155:100,max);
    setDockSize(next);writeStored("branchdesk.panel."+id,{dockSize:next});
  }
  const geometry=dockSize&&dockAxis?(dockAxis==="x"?{width:dockSize,flexShrink:0}:{height:dockSize,maxHeight:"none",flex:"none"}):{};
  return <Tag {...props} ref={root} className={`panel-window ${className}`} style={{...style,...geometry,...(!visible?{display:"none"}:{})}}>
    <div className="panel-window-bar"><span>{title}</span></div>
    {children}
    {dockAxis&&<button className={`panel-resize ${dockAxis} ${dockEdge==="start"?"start":""}`} title={`Resize ${title}`}
      aria-label={`Resize ${title}`} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onLostPointerCapture={end} onKeyDown={key}><Scaling size={12}/></button>}
  </Tag>;
}
