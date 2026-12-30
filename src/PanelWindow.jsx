import React,{useEffect,useRef,useState} from "react";
import {Scaling,Maximize2,Minimize2} from "lucide-react";
import {readStored,writeStored} from "./workspace";

const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));

export default function PanelWindow({id,title,as:Tag="section",className="",children,dockAxis,dockEdge="end",style,visible=true,...props}){
  const storageKey="branchdesk.panel."+id;
  const [floating,setFloating]=useState(()=>readStored(storageKey,{}).floating||null);
  const [dockSize,setDockSize]=useState(()=>{
    const saved=readStored("branchdesk.panel."+id,{});
    return Number.isFinite(saved?.dockSize)?saved.dockSize:null;
  });
  const gesture=useRef(null),root=useRef(null);
  function persist(size,float){writeStored(storageKey,{dockSize:size,floating:float});}
  function bounds(rect){
    const width=clamp(rect.width||500,Math.min(220,window.innerWidth-16),window.innerWidth-16);
    const height=clamp(rect.height||300,Math.min(120,window.innerHeight-16),window.innerHeight-16);
    return {width,height,x:clamp(rect.x||8,8,window.innerWidth-width-8),y:clamp(rect.y||8,8,window.innerHeight-height-8)};
  }
  useEffect(()=>{
    const restore=()=>{
      const saved=readStored(storageKey,{});
      setDockSize(Number.isFinite(saved.dockSize)?saved.dockSize:null);
      setFloating(saved.floating?bounds(saved.floating):null);
    };
    const resize=()=>setFloating(old=>old?bounds(old):null);
    window.addEventListener("branchdesk:apply-panels",restore);window.addEventListener("resize",resize);
    resize();return()=>{window.removeEventListener("branchdesk:apply-panels",restore);window.removeEventListener("resize",resize);};
  },[storageKey]);
  function toggleFloat(){
    if(floating){setFloating(null);persist(dockSize,null);return;}
    const rect=root.current.getBoundingClientRect();
    const next=bounds({x:rect.x,y:rect.y,width:Math.max(300,rect.width),height:Math.max(180,rect.height)});
    setFloating(next);persist(dockSize,next);
  }
  function floatStart(event,resize=false){
    if(!floating||event.button!==0||(!resize&&event.target.closest("button")))return;
    event.preventDefault();event.stopPropagation();
    gesture.current={x:event.clientX,y:event.clientY,float:floating,resize};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function floatMove(event){
    const g=gesture.current;if(!g?.float)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    const next=bounds(g.resize?{...g.float,width:g.float.width+dx,height:g.float.height+dy}:{...g.float,x:g.float.x+dx,y:g.float.y+dy});
    g.current=next;setFloating(next);
  }
  function floatEnd(){
    const g=gesture.current;if(!g?.float)return;
    gesture.current=null;persist(dockSize,g.current||g.float);
  }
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
    persist(size,null);
  }
  function key(event){
    if(!dockAxis||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const delta=dockAxis==="x"?(event.key==="ArrowRight"?16:event.key==="ArrowLeft"?-16:0):(event.key==="ArrowDown"?16:event.key==="ArrowUp"?-16:0);
    const current=dockSize||(dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight);
    const max=dockAxis==="x"?window.innerWidth*.7:window.innerHeight*.8;
    const next=clamp(current+delta*(dockEdge==="start"?-1:1),dockAxis==="x"?155:100,max);
    setDockSize(next);persist(next,null);
  }
  const geometry=floating?{position:"fixed",left:floating.x,top:floating.y,width:floating.width,height:floating.height,maxHeight:"none",flex:"none",zIndex:1200}:
    dockSize&&dockAxis?(dockAxis==="x"?{width:dockSize,flexShrink:0}:{height:dockSize,maxHeight:"none",flex:"none"}):{};
  return <Tag {...props} ref={root} className={`panel-window ${className} ${floating?"panel-floating":""}`} style={{...style,...geometry,...(!visible?{display:"none"}:{})}}>
    <div className={"panel-window-bar"+(floating?" floating-bar":"")} tabIndex={floating?0:undefined}
      onKeyDown={e=>{if(!floating||e.target!==e.currentTarget)return;
        const delta={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[e.key];
        if(delta){e.preventDefault();const next=bounds({...floating,x:floating.x+delta[0],y:floating.y+delta[1]});setFloating(next);persist(dockSize,next);}
      }} onPointerDown={e=>floatStart(e)}
      onPointerMove={floatMove} onPointerUp={floatEnd} onPointerCancel={floatEnd} onLostPointerCapture={floatEnd}>
      <span>{title}</span><button className="panel-float-toggle" aria-label={(floating?"Dock ":"Float ")+title}
        title={(floating?"Dock ":"Float ")+title} onClick={toggleFloat}>{floating?<Minimize2 size={13}/>:<Maximize2 size={13}/>}</button>
    </div>
    {children}
    {floating?<button className="floating-resize" aria-label={`Resize ${title}`}
      onKeyDown={e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();
        const next=bounds({...floating,width:floating.width+(e.key==="ArrowRight"?16:e.key==="ArrowLeft"?-16:0),
          height:floating.height+(e.key==="ArrowDown"?16:e.key==="ArrowUp"?-16:0)});setFloating(next);persist(dockSize,next);}}
      onPointerDown={e=>floatStart(e,true)}
      onPointerMove={floatMove} onPointerUp={floatEnd} onPointerCancel={floatEnd} onLostPointerCapture={floatEnd}><Scaling size={13}/></button>:
      dockAxis&&<button className={`panel-resize ${dockAxis} ${dockEdge==="start"?"start":""}`} title={`Resize ${title}`}
      aria-label={`Resize ${title}`} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onLostPointerCapture={end} onKeyDown={key}><Scaling size={12}/></button>}
  </Tag>;
}
