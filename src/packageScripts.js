// JSON.parse validates the document. The scanner preserves property positions.
export function scriptGutter(text) {
  if(typeof text!=="string"||text.length>2*1024*1024)return [];
  try {
    JSON.parse(text);
    let pos=0,line=1;
    function whitespace(){while(/\s/.test(text[pos]||"")&&pos<text.length){if(text[pos++]==="\n")line++;}}
    function string(){
      const start=pos++;
      while(pos<text.length){
        const c=text[pos++];
        if(c==="\\")pos++;
        else if(c==='"')return JSON.parse(text.slice(start,pos));
      }
      throw Error("Invalid string");
    }
    function value(depth=0){
      if(depth>100)throw Error("JSON nesting too deep");
      whitespace();
      if(text[pos]==="{"){
        const properties=new Map();pos++;whitespace();
        while(text[pos]!=="}"){
          const at=line,key=string();whitespace();pos++;const child=value(depth+1);
          properties.set(key,{line:at,value:child});whitespace();
          if(text[pos]!==",")break;
          pos++;whitespace();
        }
        pos++;return {properties};
      }
      if(text[pos]==="["){
        pos++;whitespace();
        while(text[pos]!=="]"){
          value(depth+1);whitespace();
          if(text[pos]!==",")break;
          pos++;whitespace();
        }
        pos++;return {};
      }
      if(text[pos]==='"')return {string:string()};
      while(pos<text.length&&!/[\s,}\]]/.test(text[pos]))pos++;
      return {};
    }
    const root=value(),scripts=root.properties?.get("scripts")?.value.properties;
    if(!scripts)return [];
    const entries=[...scripts].filter(([name,p])=>name&&!name.startsWith("-")&&typeof p.value.string==="string")
      .map(([name,p])=>({name,line:p.line}));
    // A glyph cannot identify two scripts on the same line.
    const counts=new Map();
    for(const entry of entries)counts.set(entry.line,(counts.get(entry.line)||0)+1);
    return entries.filter(entry=>counts.get(entry.line)===1);
  }catch{return [];}
}
export function isPackageFile(path){return typeof path==="string"&&path.split("/").at(-1)==="package.json";}
