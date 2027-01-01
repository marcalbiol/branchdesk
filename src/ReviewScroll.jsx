import React,{useLayoutEffect,useRef} from "react";
import {readStored,writeStored} from "./workspace";

// Store coordinates only. Each worktree, file and diff scope has its own key.
export default function ReviewScroll({identity,ready,children,className="diff-scroll",initialPosition,onPosition}) {
  const element=useRef(null),restored=useRef(false),timer=useRef(null),position=useRef(null);
  const report=useRef(onPosition);
  report.current=onPosition;
  const key="branchdesk.reviewScroll:"+JSON.stringify(identity);
  useLayoutEffect(()=>{
    if(!ready||restored.current)return;
    const saved=initialPosition?.top!=null?initialPosition:readStored(key,{top:0,left:0});
    element.current.scrollTop=saved.top||0;
    element.current.scrollLeft=saved.left||0;
    restored.current=true;
    return()=>{};
  },[ready,key,initialPosition]);
  useLayoutEffect(()=>{
    if(!ready||initialPosition?.top==null)return;
    const view=element.current;
    view.scrollTop=initialPosition.top;
    view.scrollLeft=initialPosition.left||0;
  },[ready,initialPosition]);
  useLayoutEffect(()=>()=>{clearTimeout(timer.current);if(position.current)writeStored(key,position.current);},[key]);
  function scroll(e) {
    if(!restored.current)return;
    position.current={top:e.currentTarget.scrollTop,left:e.currentTarget.scrollLeft};
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>{
      writeStored(key,position.current);
      report.current?.(position.current);
    },150);
  }
  return <div className={className} ref={element} onScroll={scroll}>{children}</div>;
}
