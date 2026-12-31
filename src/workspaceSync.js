// Each repository gets its own result. A failure never stops the other workers.
export async function runWorkspaceSync(paths,action,execute,onUpdate=()=>{},limit=3) {
  const queue=[...new Set(paths)];
  const results=new Array(queue.length);
  let next=0;
  async function worker() {
    while(next<queue.length) {
      const index=next++,path=queue[index];
      onUpdate({path,action,state:"running"});
      let entry;
      try {
        const response=await execute(path,action);
        entry={path,action,state:response?.state==="skipped"?"skipped":"completed",reason:response?.reason};
      } catch(error) {
        entry={path,action,state:"failed",reason:String(error)};
      }
      results[index]=entry;
      onUpdate(entry);
    }
  }
  await Promise.all(Array.from({length:Math.min(queue.length,Math.max(1,Math.floor(limit)||1))},worker));
  return results;
}
