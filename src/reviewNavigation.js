// Positions in the displayed rows, including folded context and inline pairs.
export function changeStarts(rows) {
  const starts=[];
  let changing=false;
  rows.forEach((row,index)=>{
    const changed=!["same","fold","omitted"].includes(row.kind);
    if(changed&&!changing)starts.push(index);
    changing=changed;
  });
  return starts;
}

export const reviewShortcuts={
  change:{previous:"ArrowUp",next:"ArrowDown"},
  file:{previous:"PageUp",next:"PageDown"},
  commit:{previous:"PageUp",next:"PageDown",shift:true}
};
