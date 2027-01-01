export const packageRunHistoryKey = "branchdesk.packageRunHistory.v1";
const recentLimit = 12;
const favoriteLimit = 24;

export function scriptRunKey(packagePath, script) {
  return JSON.stringify([packagePath, script]);
}

export function updateScriptRun(history, path, run, action = "run") {
  const previous = history[path] || {selected: "", entries: []};
  const id = scriptRunKey(run.packagePath, run.script);
  if (action === "select") return {...history, [path]: {...previous, selected: id}};
  const prior = previous.entries.find(entry => entry.id === id);
  const entry = {...prior, ...run, id};
  if (action === "favorite") entry.favorite = !prior?.favorite;
  const rest = previous.entries.filter(item => item.id !== id);
  const entries = action === "remove" ? rest : [entry, ...rest];
  const favorites = entries.filter(item => item.favorite).slice(0, favoriteLimit);
  const recents = entries.filter(item => !item.favorite).slice(0, recentLimit);
  const kept = [...favorites, ...recents];
  const selected = action === "run" ? id : previous.selected;
  return {...history, [path]: {entries: kept, selected: kept.some(item => item.id === selected) ? selected : ""}};
}
