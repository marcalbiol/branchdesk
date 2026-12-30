export function diffRows(before="", after="") {
  const a=before ? before.split("\n") : [], b=after ? after.split("\n") : [];
  let start=0, end=0;
  while(start<a.length&&start<b.length&&a[start]===b[start])start++;
  while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
  const same=(text,ln,rn)=>({left:text,right:text,ln,rn,kind:"same"});
  const rows=[];
  for(let i=0;i<start;i++)rows.push(same(a[i],i+1,i+1));
  if(start<a.length-end||start<b.length-end) {
    for(const row of middleRows(a.slice(start,a.length-end),b.slice(start,b.length-end))) {
      if(row.ln!==undefined)row.ln+=start;
      if(row.rn!==undefined)row.rn+=start;
      rows.push(row);
    }
  }
  for(let i=0;i<end;i++)rows.push(same(a[a.length-end+i],a.length-end+i+1,b.length-end+i+1));
  return rows;
}
function middleRows(a,b) {
  if(a.length*b.length>250000) return [
    ...a.map((text,i)=>({left:text,ln:i+1,kind:"remove"})),
    ...b.map((text,i)=>({right:text,rn:i+1,kind:"add"}))
  ];
  const dp=Array.from({length:a.length+1},()=>new Uint32Array(b.length+1));
  for(let i=a.length-1;i>=0;i--) for(let j=b.length-1;j>=0;j--)
    dp[i][j]=a[i]===b[j] ? dp[i+1][j+1]+1 : Math.max(dp[i+1][j],dp[i][j+1]);
  let i=0,j=0; const rows=[];
  while(i<a.length || j<b.length) {
    if(i<a.length && j<b.length && a[i]===b[j]) {
      rows.push({left:a[i],right:b[j],ln:++i,rn:++j,kind:"same"}); continue;
    }
    const l=[],r=[];
    while((i<a.length || j<b.length) && !(i<a.length && j<b.length && a[i]===b[j])) {
      if(i<a.length && (j===b.length || dp[i+1][j]>=dp[i][j+1])) { l.push([a[i],i+1]); i++; }
      else { r.push([b[j],j+1]); j++; }
    }
    for(let k=0;k<Math.max(l.length,r.length);k++) rows.push({
      left:l[k]?.[0],ln:l[k]?.[1],right:r[k]?.[0],rn:r[k]?.[1],kind:"change"
    });
  }
  return rows;
}
export function conflictParts(text) {
  const parts=[]; const re=/^<<<<<<<[^\n]*\n([\s\S]*?)(?:^\|\|\|\|\|\|\|[^\n]*\n[\s\S]*?)?^=======\r?\n([\s\S]*?)^>>>>>>>[^\n]*(?:\n|$)/gm;
  let m,last=0;
  while((m=re.exec(text))) {
    parts.push({type:"text",text:text.slice(last,m.index)});
    parts.push({type:"conflict",ours:m[1],theirs:m[2]}); last=re.lastIndex;
  }
  parts.push({type:"text",text:text.slice(last)}); return parts;
}
