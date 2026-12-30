import {diffRows} from "./diff.js";
export function patchHunks(patch) {
  const hunks=[];let current=null;
  patch.split("\n").forEach((text,id)=>{
    if(text.startsWith("@@ ")){current={header:text,lines:[]};hunks.push(current);}
    else if(current&&[" ","+","-"].includes(text[0]))
      current.lines.push({id,text,change:text[0]!==" "});
  });
  return hunks;
}
export function demoPatch(before,after) {
  const rows=diffRows(before,after);
  if(rows.some(r=>r.kind==="omitted"))throw Error("Incomplete diff. Line selection unavailable.");
  const body=[];
  for(const r of rows){
    if(r.kind==="same")body.push(" "+r.left);
    else {if(r.left!==undefined)body.push("-"+r.left);if(r.right!==undefined)body.push("+"+r.right);}
  }
  const old=body.filter(l=>l[0]!=="+").length, next=body.filter(l=>l[0]!=="-").length;
  return ["diff --git a/demo b/demo","--- a/demo","+++ b/demo",`@@ -1,${old} +1,${next} @@`,...body,""].join("\n");
}
export function demoApply(patch,selected) {
  const ids=new Set(selected), lines=patch.split("\n"), start=lines.findIndex(l=>l.startsWith("@@ "));
  return lines.slice(start+1).flatMap((l,i)=>l[0]===" "||l[0]==="-"&&!ids.has(i+start+1)||l[0]==="+"&&ids.has(i+start+1)?[l.slice(1)]:[]).join("\n");
}
