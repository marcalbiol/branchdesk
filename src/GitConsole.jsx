import React, {useEffect, useRef, useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Copy, Trash2, ArrowDownToLine} from "lucide-react";
import {isDesktop} from "./api";
import PanelWindow from "./PanelWindow";

function normalizedPath(path) {
  return String(path || "").replace(/^\\\\\?\\/, "").replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
}

export default function GitConsole({path, all = false}) {
  const [entries, setEntries] = useState([]);
  const [feedback, setFeedback] = useState("");
  const output = useRef(null);
  const active = entries.filter(entry => all || normalizedPath(entry.repo) === normalizedPath(path));
  const text = active.map(entry =>
    `[${new Date(entry.time).toLocaleTimeString()}] [${entry.repo}] ${entry.command} · ${entry.success ? "OK" : "Failed"}${entry.output ? "\n" + entry.output.trimEnd() : ""}`
  ).join("\n\n");

  useEffect(() => {
    if (!isDesktop()) return;
    let live = true;
    if (path) invoke("git_console_probe", {path}).catch(() => {});
    async function refresh() {
      try {
        const rows = await invoke("git_console_entries");
        if (live && Array.isArray(rows)) setEntries(previous =>
          previous.at(-1)?.id === rows.at(-1)?.id && previous.length === rows.length ? previous : rows);
      } catch (error) {
        if (live) setFeedback(String(error));
      }
    }
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [path]);

  async function copy() {
    try { await navigator.clipboard.writeText(text); setFeedback("Console copied"); }
    catch { setFeedback("Select the output and copy it with Ctrl+C or Cmd+C."); }
  }
  async function clear() {
    try {
      if (isDesktop()) await Promise.all([...new Set(active.map(entry => entry.repo))]
        .map(repo => invoke("clear_git_console", {repo})));
      setEntries(previous => previous.filter(entry => !all && normalizedPath(entry.repo) !== normalizedPath(path)));
      setFeedback("Console cleared");
    } catch (error) { setFeedback(String(error)); }
  }
  return <section className="full-page operation-logs git-console" aria-label="Git console">
    <div className="operation-log-actions">
      <button className="secondary" disabled={!active.length} onClick={copy}><Copy size={15}/> Copy console</button>
      <button className="secondary" disabled={!active.length} onClick={clear}><Trash2 size={15}/> Clear console</button>
      <button className="secondary" onClick={()=>output.current?.scrollTo(0, output.current.scrollHeight)}><ArrowDownToLine size={15}/> Go to end</button>
      <span role="status">{feedback}</span>
    </div>
    <textarea ref={output} aria-label="Git console output" readOnly value={text}
      placeholder="Git operations will appear here during this session." spellCheck={false}/>
  </section>;
}

export function HistoryConsoleTabs({repo, tab, onTabChange, actions, children}) {
  const [consoleOpened,setConsoleOpened]=useState(false);
  return <div className="history-console-tabs">
    <div className="history-console-switch">
      <div className="history-view-buttons" role="group" aria-label="Git views">
        <button className={tab==="history"?"active":"secondary"} aria-pressed={tab==="history"} onClick={()=>onTabChange("history")}>Log</button>
        <button className={tab==="console"?"active":"secondary"} aria-pressed={tab==="console"}
          onClick={()=>{setConsoleOpened(true);onTabChange(tab==="console"?"history":"console");}}>Console</button>
      </div>
      <div className="history-branch-actions" role="group" aria-label="Branch actions">{actions}</div>
    </div>
    <div className="history-console-content">{children}</div>
    {consoleOpened&&<PanelWindow id="git-console" title="Git console" className="history-console-dock" dockAxis="y" dockEdge="start"
      visible={tab==="console"}><GitConsole key={repo.path} path={repo.path}/></PanelWindow>}
  </div>;
}

export function OperationConsoleTabs({children}) {
  const [tab, setTab] = useState("logs");
  return <div className="history-console-tabs">
    <div className="history-console-switch" role="group" aria-label="Operation views">
      <button className={tab==="logs"?"active":"secondary"} aria-pressed={tab==="logs"} onClick={()=>setTab("logs")}>Operation logs</button>
      <button className={tab==="console"?"active":"secondary"} aria-pressed={tab==="console"} onClick={()=>setTab("console")}>Git console</button>
    </div>
    {tab==="logs"?children:<GitConsole all/>}
  </div>;
}
