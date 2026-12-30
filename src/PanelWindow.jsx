import React,{useRef,useState} from "react";
import {GripHorizontal,Maximize2,Minimize2,Scaling} from "lucide-react";
import {readStored,writeStored} from "./workspace";

let topLayer=40;
const clamp=(n,min,max)=>Math.max(min,Math.min(Math.max(min,max),n));
function bounds(rect){
  const width=clamp(rect.width,220,window.innerWidth-16);
  const height=clamp(rect.height,130,window.innerHeight-16);
  return {x:clamp(rect.x,8,window.innerWidth-width-8),y:clamp(rect.y,8,window.innerHeight-height-8),width,height};
}
function savedWindow(id){
  const saved=readStored("branchdesk.panel."+id,{});
  const r=saved?.rect;
  return r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)
    ?{floating:!!saved.floating,rect:bounds(r),dockSize:Number.isFinite(saved.dockSize)?saved.dockSize:null}
    :{floating:false,rect:null,dockSize:Number.isFinite(saved?.dockSize)?saved.dockSize:null};
}

// Keep the panel's children mounted while changing its position.
export default function PanelWindow({id,title,as:Tag="section",className="",children,dockAxis,dockEdge="end",style,visible=true,...props}){
  const [state,setState]=useState(()=>savedWindow(id));
  const [layer,setLayer]=useState(40);
  const root=useRef(null),gesture=useRef(null),current=useRef(state);
  current.current=state;
  React.useEffect(()=>{
    function resize(){
      const s=current.current;
      if(!s.floating||!s.rect)return;
      const next={...s,rect:bounds(s.rect)};
      current.current=next;setState(next);writeStored("branchdesk.panel."+id,next);
    }
    window.addEventListener("resize",resize);
    return()=>window.removeEventListener("resize",resize);
  },[id]);
  function update(next,persist=false){
    current.current=next;setState(next);
    if(persist)writeStored("branchdesk.panel."+id,next);
  }
  function raise(){setLayer(++topLayer);}
  function floatRect(){
    const r=root.current.getBoundingClientRect();
    return bounds({x:r.x,y:r.y,width:Math.min(r.width,Math.max(360,window.innerWidth*.72)),
      height:Math.min(r.height,Math.max(180,window.innerHeight*.65))});
  }
  function toggle(){
    const s=current.current;
    update({...s,floating:!s.floating,rect:s.rect||floatRect()},true);raise();
  }
  function start(e,kind){
    if(e.button!==0)return;
    e.preventDefault();e.stopPropagation();
    const s=current.current,r=s.floating?s.rect:floatRect();
    gesture.current={kind,x:e.clientX,y:e.clientY,rect:r,state:s,dockSize:s.dockSize||(
      dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight)};
    e.currentTarget.setPointerCapture(e.pointerId);raise();
  }
  function move(e){
    const g=gesture.current;if(!g)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(g.kind==="move"){
      if(!g.state.floating&&Math.abs(dx)+Math.abs(dy)<4)return;
      update({...g.state,floating:true,rect:bounds({...g.rect,x:g.rect.x+dx,y:g.rect.y+dy})});
    }else if(g.state.floating){
      update({...g.state,rect:bounds({...g.rect,width:g.rect.width+dx,height:g.rect.height+dy})});
    }else if(dockAxis){
      const max=dockAxis==="x"?window.innerWidth*.7:window.innerHeight*.8;
      update({...g.state,dockSize:clamp(g.dockSize+(dockAxis==="x"?dx:dy)*(dockEdge==="start"?-1:1),dockAxis==="x"?155:100,max)});
    }
  }
  function end(){
    if(!gesture.current)return;
    gesture.current=null;writeStored("branchdesk.panel."+id,current.current);
  }
  function key(e,kind){
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const s=current.current,dx=e.key==="ArrowRight"?16:e.key==="ArrowLeft"?-16:0,dy=e.key==="ArrowDown"?16:e.key==="ArrowUp"?-16:0;
    if(kind==="move"){
      const r=s.floating?s.rect:floatRect();
      update({...s,floating:true,rect:bounds({...r,x:r.x+dx,y:r.y+dy})},true);raise();
    }else if(s.floating){
      update({...s,rect:bounds({...s.rect,width:s.rect.width+dx,height:s.rect.height+dy})},true);
    }else if(dockAxis){
      const size=s.dockSize||(dockAxis==="x"?root.current.offsetWidth:root.current.offsetHeight);
      update({...s,dockSize:clamp(size+(dockAxis==="x"?dx:dy)*(dockEdge==="start"?-1:1),dockAxis==="x"?155:100,dockAxis==="x"?window.innerWidth*.7:window.innerHeight*.8)},true);
    }
  }
  const handlers=kind=>({onPointerDown:e=>start(e,kind),onPointerMove:move,onPointerUp:end,onPointerCancel:end,
    onLostPointerCapture:end,onKeyDown:e=>key(e,kind)});
  const r=state.floating&&state.rect;
  const geometry=r?{position:"fixed",left:r.x,top:r.y,width:r.width,height:r.height,zIndex:layer,
    flex:"none",maxWidth:"none",maxHeight:"none",margin:0}:state.dockSize&&dockAxis?
    (dockAxis==="x"?{width:state.dockSize,flexShrink:0}:{height:state.dockSize,maxHeight:"none",flex:"none"}):{};
  return <Tag {...props} ref={root} className={`panel-window ${state.floating?"panel-floating":""} ${className}`}
    style={{...style,...geometry,...(!visible?{display:"none"}:{})}} onPointerDownCapture={state.floating?raise:undefined}>
    <div className="panel-window-bar" {...handlers("move")}>
      <button className="panel-grip" title={`Move ${title}`} aria-label={`Move ${title}`} {...handlers("move")}><GripHorizontal size={15}/><span>{title}</span></button>
      <button className="panel-dock" title={state.floating?`Dock ${title}`:`Float ${title}`} aria-label={state.floating?`Dock ${title}`:`Float ${title}`} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()} onClick={toggle}>
        {state.floating?<Minimize2 size={14}/>:<Maximize2 size={14}/>}</button>
    </div>
    {children}
    {(state.floating||dockAxis)&&<button className={`panel-resize ${state.floating?"corner":dockAxis} ${!state.floating&&dockEdge==="start"?"start":""}`} title={`Resize ${title}`}
      aria-label={`Resize ${title}`} {...handlers("resize")}><Scaling size={12}/></button>}
  </Tag>;
}
