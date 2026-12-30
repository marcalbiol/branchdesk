export function normalizeHistoryFilters(value={}){
  return {text:String(value.text||"").slice(0,1024),author:String(value.author||"").slice(0,1024),
    age:["all","7d","30d","1y"].includes(value.age)?value.age:"all",
    reference:String(value.reference||"").slice(0,1024),path:String(value.path||"").slice(0,1024)};
}
export function changeSavedFilter(rows,action,{id,name,filters}){
  const label=String(name||"").trim().slice(0,60);
  if((action==="add"||action==="rename")&&!label)throw Error("Enter a name.");
  if((action==="add"||action==="rename")&&rows.some(r=>r.id!==id&&r.name.toLowerCase()===label.toLowerCase()))
    throw Error("A filter with that name already exists.");
  if(action==="add"){
    if(rows.length>=50)throw Error("The limit of 50 saved filters was reached.");
    return [...rows,{id,name:label,filters:normalizeHistoryFilters(filters)}];
  }
  if(action==="delete")return rows.filter(r=>r.id!==id);
  if(action==="rename")return rows.map(r=>r.id===id?{...r,name:label}:r);
  if(action==="update")return rows.map(r=>r.id===id?{...r,filters:normalizeHistoryFilters(filters)}:r);
  return rows;
}
