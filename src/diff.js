export function diffRows(before="", after="") {
  const a=before ? before.split("\n") : [], b=after ? after.split("\n") : [];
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
