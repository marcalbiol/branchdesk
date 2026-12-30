import React,{useEffect} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";

export default function ReviewSteps({label,index,count,onStep,shortcut}) {
  function move(delta) {
    const next=index+delta;
    if(next>=0&&next<count)onStep(next);
  }
  useEffect(()=>{
    if(!shortcut||!count)return;
    const key=e=>{
      if(!e.altKey||e.ctrlKey||e.metaKey||!!e.shiftKey!==!!shortcut.shift||
        e.target?.closest?.("input,textarea,[contenteditable=true],.monaco-editor,.xterm,.overlay,.palette-overlay")||
        document.querySelector(".overlay,.palette-overlay"))return;
      if(e.key===shortcut.previous||e.key===shortcut.next){
        const next=index+(e.key===shortcut.next?1:-1);
        if(next>=0&&next<count){e.preventDefault();onStep(next);}
      }
    };
    window.addEventListener("keydown",key);
    return()=>window.removeEventListener("keydown",key);
  },[index,count,onStep,shortcut]);
  if(!count)return null;
  return <div className="review-steps" aria-label={label+" navigation"}>
    <button aria-label={"Previous "+label.toLowerCase()} title={"Previous "+label.toLowerCase()} disabled={index<=0} onClick={()=>move(-1)}><ChevronLeft size={15}/></button>
    <span aria-live="polite">{index<0?count+" "+label.toLowerCase()+(count===1?"":"s"):label+" "+(index+1)+" / "+count}</span>
    <button aria-label={"Next "+label.toLowerCase()} title={"Next "+label.toLowerCase()} disabled={index>=count-1} onClick={()=>move(1)}><ChevronRight size={15}/></button>
  </div>;
}
