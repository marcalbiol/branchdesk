import {diffRows} from "../src/diff.js";
for(const size of [10000,50000]){
  const lines=Array.from({length:size},(_,i)=>"line "+i);
  const before=lines.join("\n");
  lines[10]="first";
  lines[size-10]="last";
  const after=lines.join("\n");
  const samples=[];
  let rows;
  for(let i=0;i<11;i++){
    const start=performance.now();
    rows=diffRows(before,after);
    if(i)samples.push(performance.now()-start);
  }
  samples.sort((a,b)=>a-b);
  console.log({size,rows:rows.length,changed:rows.filter(r=>r.kind!=="same").length,
    medianMs:(samples[4]+samples[5])/2});
}
