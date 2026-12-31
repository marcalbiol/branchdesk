import React from "react";
import {Play,Square} from "lucide-react";
import "./package-run.css";

export default function PackageRunToolbar({info,script,manager,onScript,onManager,onRun,onStop,running}) {
  return <div className="package-run-toolbar" aria-label="Package scripts" title={info.path}>
    <span className="package-run-label">Scripts</span>
    <select aria-label="Package script" title={info.path} value={script} onChange={e=>onScript(e.target.value)}>
      {info.scripts.map(s=><option key={s}>{s}</option>)}
    </select>
    <select aria-label="Package manager" title="Package manager" value={manager} onChange={e=>onManager(e.target.value)}>
      <option value="">Manager…</option>
      {["npm","pnpm","yarn","bun"].map(m=><option key={m} value={m} disabled={!info.available.includes(m)}>{m}{info.available.includes(m)?"":" (missing)"}</option>)}
    </select>
    {running?<button className="icon-btn package-stop" aria-label={"Stop "+script} title={"Stop "+script} onClick={onStop}><Square size={16}/></button>:
      <button className="icon-btn package-play" aria-label={"Run "+script} title={"Run "+script+" · "+info.path}
        disabled={!script||!manager} onClick={()=>onRun(info.path,script,manager)}><Play size={17}/></button>}
  </div>;
}
