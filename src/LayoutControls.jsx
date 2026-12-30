import React,{useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowDown,ArrowUp,Columns2,GripVertical,LayoutPanelLeft,RotateCcw} from "lucide-react";
import {DEFAULT_LAYOUT,moveItem} from "./workspaceLayout.js";
import LayoutProfilesMenu from "./LayoutProfilesMenu";
import {applyPanels} from "./namedLayouts";

export function ResizeHandle({label,value,min,max,direction=1,onChange}){
  const start=useRef(null);
  function down(e){
    if(e.button!==0)return;
    start.current={x:e.clientX,value};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();
  }
  function move(e){if(start.current)onChange(Math.max(min,Math.min(max,start.current.value+(e.clientX-start.current.x)*direction)));}
  function end(){start.current=null;}
  return <div className="layout-resize" role="separator" aria-label={label} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(value)} tabIndex={0}
    onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();onChange(Math.max(min,Math.min(max,value+(e.key==="ArrowRight"?12:-12)*direction)));}}}/>;
}

export default function LayoutControls({layout,setLayout,labels,theme}){
  const [open,setOpen]=useState(false);
  const root=useRef(null);
  const toggle=useRef(null);
  const popover=useRef(null);
  const [position,setPosition]=useState({top:8,left:8,maxHeight:"calc(100vh - 16px)"});
  React.useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target)&&!popover.current?.contains(e.target))setOpen(false);};
    const key=e=>{if(e.key==="Escape"){setOpen(false);toggle.current?.focus();}};
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",key);};
  },[open]);
  useLayoutEffect(()=>{
    if(!open)return;
    function place(){
      const anchor=root.current?.querySelector("button[aria-label='Arrange workspace']")?.getBoundingClientRect();
      const menu=popover.current;
      if(!anchor||!menu)return;
      const margin=8,gap=6,width=menu.offsetWidth;
      const height=Math.min(menu.scrollHeight,window.innerHeight-margin*2);
      const below=window.innerHeight-anchor.bottom-gap-margin;
      const above=anchor.top-gap-margin;
      const top=below>=height||below>=above?anchor.bottom+gap:Math.max(margin,anchor.top-height-gap);
      const maxHeight=Math.max(120,window.innerHeight-top-margin);
      const left=Math.max(margin,Math.min(window.innerWidth-width-margin,anchor.right-width));
      setPosition({top,left,maxHeight});
    }
    place();
    window.addEventListener("resize",place);
    window.addEventListener("scroll",place,true);
    return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);};
  },[open,layout.navOrder]);
  function shift(index,delta){
    const target=index+delta;
    if(target>=0&&target<layout.navOrder.length)setLayout(l=>({...l,navOrder:moveItem(l.navOrder,l.navOrder[index],l.navOrder[target])}));
  }
  return <div className="layout-controls" ref={root}>
    <button ref={toggle} className="icon-btn" title="Arrange workspace" aria-label="Arrange workspace" aria-expanded={open} onClick={()=>setOpen(!open)}><LayoutPanelLeft size={17}/></button>
    {open&&createPortal(<div className="layout-popover dropdown" data-theme={theme} ref={popover} style={position} role="dialog" aria-label="Arrange workspace">
      <strong>Arrange workspace</strong>
      <button onClick={()=>setLayout(l=>({...l,filesSide:l.filesSide==="left"?"right":"left"}))}><Columns2 size={15}/> Swap changes and diff panels</button>
      <span className="layout-caption">Navigation order</span>
      {layout.navOrder.map((id,i)=><div className="layout-order" key={id}><GripVertical size={13}/><span>{labels[id]}</span>
        <button aria-label={"Move "+labels[id]+" up"} disabled={!i} onClick={()=>shift(i,-1)}><ArrowUp size={14}/></button>
        <button aria-label={"Move "+labels[id]+" down"} disabled={i===layout.navOrder.length-1} onClick={()=>shift(i,1)}><ArrowDown size={14}/></button></div>)}
      <LayoutProfilesMenu layout={layout} setLayout={setLayout}/>
      <button onClick={()=>{setLayout({...DEFAULT_LAYOUT,navOrder:[...DEFAULT_LAYOUT.navOrder]});applyPanels({},true);}}><RotateCcw size={15}/> Reset layout</button>
    </div>,document.body)}
  </div>;
}
