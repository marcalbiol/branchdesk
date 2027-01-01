export function shelfHunks(patch) {
  const hunks=[];
  for(const line of patch.split("\n")) if(line.startsWith("@@ ")) hunks.push(line);
  return hunks;
}

// An absent entry is excluded, null selects the entire file.
export function shelfFiles(files, selection, includeExpected=false) {
  return files.filter(f=>Object.hasOwn(selection,f.path)).map(f=>({
    path:f.path,
    ...(selection[f.path]===null?{}:{hunks:selection[f.path]}),
    ...(includeExpected?{expected:f.patch}:{})
  }));
}
export function shelfPreview(files,selection) {
  return files.filter(f=>Object.hasOwn(selection,f.path)).map(f=>{
    if(selection[f.path]===null)return f.patch;
    const lines=f.patch.split(/(?<=\n)/), selected=new Set(selection[f.path]);
    let hunk=-1;
    return lines.filter(line=>{
      if(line.startsWith("@@ "))hunk++;
      return hunk<0||selected.has(hunk);
    }).join("");
  }).join("");
}
