import {readStored,writeStored} from "./workspace.js";
const prefix="branchdesk.panel.";
export function capturePanels(){
  const panels={};
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(key?.startsWith(prefix))panels[key]=readStored(key,{});
    }
  }catch{}
  return panels;
}
export function applyPanels(panels={},reset=false){
  try{
    if(reset)Object.keys(capturePanels()).forEach(key=>localStorage.removeItem(key));
    for(const [key,value] of Object.entries(panels))if(key.startsWith(prefix))writeStored(key,value);
  }catch{}
  window.dispatchEvent(new Event("branchdesk:apply-panels"));
}
export function updateNamedLayouts(rows,action,{id,name,layout,panels}){
  const label=String(name||"").trim().slice(0,60);
  if((action==="add"||action==="rename")&&!label)throw Error("Enter a name.");
  if((action==="add"||action==="rename")&&rows.some(r=>r.id!==id&&r.name.toLowerCase()===label.toLowerCase()))
    throw Error("A layout with that name already exists.");
  if(action==="add"){
    if(rows.length>=30)throw Error("The limit of 30 layouts was reached.");
    return [...rows,{id,name:label,layout,panels}];
  }
  if(action==="rename")return rows.map(r=>r.id===id?{...r,name:label}:r);
  if(action==="delete")return rows.filter(r=>r.id!==id);
  if(action==="update")return rows.map(r=>r.id===id?{...r,layout,panels}:r);
  return rows;
}
