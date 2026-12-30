export function foldDiffRows(rows, expanded = new Set(), context = 3) {
  if (!rows.some(row => row.kind !== "same")) return rows;
  const result = [];
  for (let start = 0; start < rows.length;) {
    if (rows[start].kind !== "same") {
      result.push(rows[start++]);
      continue;
    }
    let end = start + 1;
    while (end < rows.length && rows[end].kind === "same") end++;
    const first = start === 0 ? start : Math.min(end, start + context);
    const last = end === rows.length ? end : Math.max(first, end - context);
    if (last - first > 1 && !expanded.has(start)) {
      for (let i = start; i < first; i++) result.push(rows[i]);
      result.push({kind: "fold", foldKey: start, count: last - first});
      for (let i = last; i < end; i++) result.push(rows[i]);
    } else {
      for (let i = start; i < end; i++) result.push(rows[i]);
    }
    start = end;
  }
  return result;
}
