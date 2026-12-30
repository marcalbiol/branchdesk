import React, {useState, useSyncExternalStore} from "react";
import {Copy, Trash2} from "lucide-react";
import {subscribeLogs, getLogs, clearLogs, formatLogs} from "./operationLog";

export default function OperationLogs() {
  const logs = useSyncExternalStore(subscribeLogs, getLogs);
  const [feedback, setFeedback] = useState("");
  const text = formatLogs(logs);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setFeedback("Logs copied"); }
    catch { setFeedback("Select the text below and copy it with Ctrl+C or Cmd+C."); }
  }
  return <section className="full-page operation-logs" aria-label="Operation logs">
    <div className="operation-log-actions">
      <button className="secondary" disabled={!logs.length} onClick={copy}><Copy size={15}/> Copy logs</button>
      <button className="secondary" disabled={!logs.length} onClick={()=>{clearLogs();setFeedback("");}}><Trash2 size={15}/> Clear logs</button>
      <span role="status">{feedback}</span>
    </div>
    <textarea aria-label="Operation log output" readOnly value={text} placeholder="No errors recorded in this session." spellCheck={false}/>
  </section>;
}
