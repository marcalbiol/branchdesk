import React,{useEffect,useImperativeHandle,useRef,useState} from "react";
import {Terminal as XTerminal} from "@xterm/xterm";
import {FitAddon} from "@xterm/addon-fit";
import {invoke} from "@tauri-apps/api/core";
import {listen} from "@tauri-apps/api/event";
import {moveItem} from "./workspaceLayout.js";
import {endSession,trackScriptSession} from "./runSessions.js";
import PanelWindow from "./PanelWindow";
import {Plus, X, Terminal as TerminalIcon, ChevronDown} from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";

function TerminalView({tab,active,handlers,launches,onStatus,onScriptStarted}) {
  const host=useRef(null),term=useRef(null),fit=useRef(null),started=useRef(false),queue=useRef(Promise.resolve());
  const statusRef=useRef(tab.status);statusRef.current=tab.status;
  useEffect(()=>{
    let live=true;
    let pendingAck=0,ackTimer;
    function flushAck(){
      clearTimeout(ackTimer);ackTimer=undefined;
      if(!pendingAck)return;
      const bytes=pendingAck;pendingAck=0;
      invoke("terminal_ack",{id:tab.id,bytes}).catch(()=>{});
    }
    const t=new XTerminal({cursorBlink:true,scrollback:3000,fontSize:13,theme:{background:"#17191f",foreground:"#d7dbe5"}});
    const addon=new FitAddon();t.loadAddon(addon);t.open(host.current);term.current=t;fit.current=addon;
    try{if(active)addon.fit();}catch{}
    handlers.current.set(tab.id,bytes=>t.write(Uint8Array.from(bytes),()=>{
      if(!live)return;
      pendingAck+=bytes.length;
      if(pendingAck>=65536)flushAck();
      else if(ackTimer===undefined)ackTimer=setTimeout(flushAck,16);
    }));
    const input=t.onData(data=>{
      if(!started.current)return;
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        for(let i=0;i<data.length;i+=4096)await invoke("terminal_write",{id:tab.id,data:data.slice(i,i+4096)});
      }).catch(e=>{if(live)t.writeln("\r\n"+String(e));});
    });
    const resize=t.onResize(({rows,cols})=>{
      if(started.current)invoke("terminal_resize",{id:tab.id,rows,cols}).catch(()=>{});
    });
    const observer=new ResizeObserver(()=>{try{if(host.current?.clientWidth&&host.current?.clientHeight)addon.fit();}catch{}});
    observer.observe(host.current);
    if(statusRef.current!=="running"){
      return()=>{live=false;handlers.current.delete(tab.id);observer.disconnect();input.dispose();resize.dispose();t.dispose();};
    }
    const launch=tab.script?"terminal_start_script":"terminal_start";
    const args=tab.script?{packagePath:tab.packagePath,script:tab.script,manager:tab.manager,args:tab.args,env:tab.env}:{shell:tab.shell};
    const pending=invoke(launch,{id:tab.id,path:tab.path,...args,rows:t.rows,cols:t.cols}).then(async()=>{
      if(!live||statusRef.current==="stopped"){await invoke("terminal_close",{id:tab.id}).catch(()=>{});return;}
      started.current=true;
      if(tab.script)onScriptStarted(tab,"run");
      invoke("terminal_resize",{id:tab.id,rows:t.rows,cols:t.cols}).catch(()=>{});
    }).catch(e=>{started.current=false;if(live){t.writeln("Unable to start terminal: "+String(e));onStatus(tab.id,"failed");}})
      .finally(()=>launches.current.delete(tab.id));
    launches.current.set(tab.id,pending);
    return()=>{
      live=false;clearTimeout(ackTimer);handlers.current.delete(tab.id);observer.disconnect();input.dispose();resize.dispose();t.dispose();
      if(started.current)invoke("terminal_close",{id:tab.id}).catch(()=>{});
      started.current=false;
    };
  },[tab.id]);
  useEffect(()=>{if(active&&term.current){try{fit.current.fit();term.current.focus();}catch{}}},[active]);
  return <div className="terminal-view" style={{display:active?"block":"none"}} ref={host}/>;
}

export default function TerminalPanel({repo,visible,openRequest,onHide,scriptRequest,controller,onSessionsChange,onScriptStarted}) {
  const [profiles,setProfiles]=useState([]),[ready,setReady]=useState(false),[error,setError]=useState("");
  const [tabs,setTabs]=useState([]),[active,setActive]=useState(""),[shell,setShell]=useState("");
  const [closing,setClosing]=useState(""),[viewPath,setViewPath]=useState(""),height=280;
  const handlers=useRef(new Map()),tabsRef=useRef([]),lastRequest=useRef(0),lastScript=useRef(""),dragTab=useRef(null);
  const launches=useRef(new Map());
  tabsRef.current=tabs;
  const shownPath=viewPath||repo.path;
  const projectTabs=tabs.filter(tab=>tab.path===shownPath);
  const activeTab=projectTabs.some(tab=>tab.id===active)?active:projectTabs.at(-1)?.id||"";
  const status=(id,value,code=null)=>{
    const endedAt=Date.now();
    setTabs(list=>endSession(list,id,value,code,endedAt));
  };
  async function stop(id) {
    status(id,"stopped");
    await launches.current.get(id);
    try { await invoke("terminal_close",{id}); } catch {}
  }
  function addScript(request) {
    const startedAt=Date.now();
    setTabs(list=>trackScriptSession(list,request,startedAt));
    setViewPath(request.path);
    setActive(request.id);
  }
  useImperativeHandle(controller,()=>({
    stopScript(packagePath,script,path) {
      const tab=tabsRef.current.findLast(t=>t.path===path&&t.packagePath===packagePath&&t.script===script&&t.status==="running");
      if(tab)return stop(tab.id);
    },
    stop,
    show(id) {
      const tab=tabsRef.current.find(t=>t.id===id);
      if(tab){setViewPath(tab.path);setActive(id);}
    },
    async restart(id) {
      const tab=tabsRef.current.find(t=>t.id===id&&t.script);
      if(!tab)return;
      if(tab.status==="running")await stop(id);
      addScript({...tab,id:crypto.randomUUID()});
    },
    close
  }));
  useEffect(()=>{
    if(!scriptRequest||lastScript.current===scriptRequest.id)return;
    lastScript.current=scriptRequest.id;
    addScript(scriptRequest);
  },[scriptRequest]);
  useEffect(()=>{onSessionsChange?.(tabs.filter(t=>t.script));},[tabs,onSessionsChange]);
  useEffect(()=>{setViewPath("");},[repo.path]);
  useEffect(()=>{
    let live=true,unlisten=[];
    Promise.all([
      listen("terminal-output",e=>handlers.current.get(e.payload.id)?.(e.payload.data)),
      listen("terminal-exit",e=>status(e.payload.id,e.payload.code===0?"success":"failed",e.payload.code)),
      invoke("terminal_profiles")
    ]).then(([a,b,p])=>{
      if(!live){a();b();return;}
      unlisten=[a,b];setProfiles(p);
      let saved="";try{saved=localStorage.getItem("branchdesk.terminalShell")||"";}catch{}
      setShell(p.find(x=>x.id===saved)?.id||p[0]?.id||"");setReady(true);
    }).catch(e=>{if(live)setError(String(e));});
    return()=>{live=false;unlisten.forEach(f=>f());};
  },[]);
  function create() {
    if(repo.demo||!shell)return;
    setViewPath("");
    const id=crypto.randomUUID();
    setTabs(list=>[...list,{id,path:repo.path,name:repo.name,shell,status:"running"}]);setActive(id);
  }
  useEffect(()=>{
    if(!visible||!ready||!openRequest||lastRequest.current===openRequest)return;
    lastRequest.current=openRequest;
    setViewPath("");
    const existing=tabsRef.current.find(t=>t.path===repo.path&&t.status==="running");
    if(existing)setActive(existing.id);else create();
  },[visible,ready,openRequest,repo.path,shell]);
  function close(id) {
    const list=tabsRef.current.filter(t=>t.id!==id);
    setTabs(list);if(active===id)setActive(list.filter(t=>t.path===shownPath).at(-1)?.id||"");setClosing("");
  }
  return <PanelWindow as="section" id="terminal" title="Terminal" className="terminal-panel" dockAxis="y" dockEdge="start" visible={visible} style={{height}} aria-label="Integrated terminal">

    <header className="terminal-header"><TerminalIcon size={16}/><b>Terminal</b>
      {shownPath!==repo.path&&<button title={shownPath} onClick={()=>setViewPath("")}>Return to current worktree</button>}
      <div className="terminal-tabs">{projectTabs.map(t=><div key={t.id} draggable onDragStart={e=>{dragTab.current=t.id;e.dataTransfer.setData("text/plain",t.id);}} onDragOver={e=>{if(dragTab.current)e.preventDefault();}} onDrop={e=>{e.preventDefault();const ids=moveItem(tabsRef.current.map(t=>t.id),dragTab.current,t.id);setTabs(ids.map(id=>tabsRef.current.find(t=>t.id===id)));dragTab.current=null;}} onDragEnd={()=>{dragTab.current=null;}} className={activeTab===t.id?"terminal-tab active":"terminal-tab"}>
        <button title={t.path} onClick={()=>setActive(t.id)}>{t.name} · {t.script?t.manager:t.shell}</button>
        <button aria-label={"Close terminal "+t.name} onClick={()=>t.status==="running"?setClosing(t.id):close(t.id)}><X size={13}/></button>
      </div>)}</div>
      <select aria-label="Terminal shell" value={shell} onChange={e=>{setShell(e.target.value);try{localStorage.setItem("branchdesk.terminalShell",e.target.value);}catch{}}}>{profiles.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select>
      <button className="icon-btn" title="New terminal" disabled={repo.demo||!shell} onClick={create}><Plus size={16}/></button>
      <button className="icon-btn" title="Hide terminal" onClick={onHide}><ChevronDown size={16}/></button>
    </header>
    {closing&&<div className="terminal-confirm" role="alertdialog" aria-label="Close terminal"><span>Close this terminal and stop its running processes?</span>
      <button className="secondary" onClick={()=>setClosing("")}>Cancel</button><button className="primary" onClick={()=>close(closing)}>Close terminal</button></div>}
    <div className="terminal-body">
      {ready&&tabs.map(t=><TerminalView key={t.id} tab={t} active={visible&&t.path===shownPath&&activeTab===t.id}
        handlers={handlers} launches={launches} onStatus={status} onScriptStarted={onScriptStarted}/>)}
      {!projectTabs.length&&<p>{error|| (repo.demo?"Open a local repository to start a terminal.":profiles.length?"Select New terminal to start a session.":"No supported shell found.")}</p>}
      {projectTabs.filter(t=>t.id===activeTab&&t.status!=="running").map(t=>
        <div className="terminal-exit" key={t.id}>{t.status}{t.code==null?"":` · exit ${t.code}`}</div>)}
    </div>
  </PanelWindow>;
}
