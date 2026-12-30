// Session only: never persist Git output or command arguments.
const LIMIT = 200;
let entries = [];
const listeners = new Set();
let sequence = 0;

export function redactLog(value) {
  return String(value ?? "")
    .replace(/\b(https?|ssh|git):\/\/[^\s/]*@/gi, "$1://[redacted]@")
    .replace(/\b(https?|ssh|git):\/\/[^\s?#]+[?#][^\s]*/gi, "$1://[redacted]")
    .replace(/\b(authorization\s*[:=]\s*)(?:bearer\s+|basic\s+)?[^\s,;]+/gi, "$1[redacted]")
    .replace(/\b((?:access[_-]?token|token|password|passwd|secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, "$1[redacted]")
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|glpat-[A-Za-z0-9_-]+)\b/g, "[redacted]")
    .slice(0, 12000);
}

export function addLog(level, operation, message) {
  const clean = redactLog(message) || "No error details were returned.";
  const last = entries.at(-1);
  if (last && last.level === level && last.operation === operation && last.message === clean) {
    entries = [...entries.slice(0, -1), {...last, time: new Date().toISOString(), count: last.count + 1}];
  } else {
    entries = [...entries, {id: ++sequence, time: new Date().toISOString(), level, operation: redactLog(operation), message: clean, count: 1}].slice(-LIMIT);
  }
  listeners.forEach(fn => fn());
  return clean;
}

export const subscribeLogs = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const getLogs = () => entries;
export function clearLogs() { entries = []; listeners.forEach(fn => fn()); }
export function formatLogs(logs) {
  return logs.map(e => `[${e.time}] ${e.level.toUpperCase()} ${e.operation}${e.count > 1 ? ` (×${e.count})` : ""}\n${e.message}`).join("\n\n");
}
