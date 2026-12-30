export function layoutGraph(commits) {
  let lanes=[];
  return commits.map(commit=>{
    let lane=lanes.indexOf(commit.hash);
    if(lane<0){lane=lanes.length;lanes.push(commit.hash);}
    const before=[...lanes];
    const parents=(commit.parents||"").split(" ").filter(Boolean);
    const after=before.filter((_,i)=>i!==lane);
    let insert=lane;
    for(const parent of parents){
      if(!after.includes(parent)){after.splice(Math.min(insert,after.length),0,parent);insert++;}
    }
    const edges=[];
    before.forEach((hash,i)=>{
      const targets=i===lane?parents:[hash];
      targets.forEach(target=>{const j=after.indexOf(target);if(j>=0)edges.push({from:i,to:j,color:i});});
    });
    lanes=after;
    return {lane,edges,width:Math.max(before.length,after.length,1)};
  });
}
