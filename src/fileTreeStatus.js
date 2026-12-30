// Summarize Git status and unsaved editor drafts for files and their ancestors.
export function fileTreeStatus(changes,draftPaths=[]) {
  const statuses=new Map();
  const priority={modified:1,added:2,deleted:3,draft:4,conflict:5};
  function mark(path,status) {
    const parts=path.split("/");
    for(let i=parts.length;i>0;i--){
      const key=parts.slice(0,i).join("/"),old=statuses.get(key);
      if(!old||priority[status]>priority[old])statuses.set(key,status);
    }
  }
  for(const change of changes){
    const codes=(change.index||" ")+(change.work||" ");
    const status=change.conflict?"conflict":codes.includes("D")?"deleted":
      codes.includes("A")||codes.includes("?")?"added":"modified";
    mark(change.path,status);
  }
  for(const path of draftPaths)if(path)mark(path,"draft");
  return statuses;
}

export const statusLabel={modified:"Modified",added:"Added",deleted:"Deleted",draft:"Unsaved changes",conflict:"Conflict"};
