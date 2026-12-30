/** Keep checked-out local branches in most-recently-used order. */
export function recentBranches(previous,current,branches,limit=8) {
  const available=new Set(branches);
  return [...new Set([current,...(Array.isArray(previous)?previous:[])].filter(name=>name&&available.has(name)))].slice(0,limit);
}
