/** Build a directory tree while retaining full ref names for Git operations. */
export function referenceTree(names) {
  const root={directories:[],entries:[]};
  for(const name of names) {
    const parts=name.split("/");
    let node=root,path="";
    for(const part of parts.slice(0,-1)) {
      path=path?path+"/"+part:part;
      let directory=node.directories.find(d=>d.name===part);
      if(!directory) {
        directory={name:part,path,tree:{directories:[],entries:[]}};
        node.directories.push(directory);
      }
      node=directory.tree;
    }
    node.entries.push({name,label:parts.at(-1)});
  }
  return root;
}
