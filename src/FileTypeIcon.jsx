import React from "react";
import {FileCode2,FileJson,FileText} from "lucide-react";

const extensions={
  ts:["TS","code"],tsx:["TSX","code"],js:["JS","code"],jsx:["JSX","code"],mjs:["JS","code"],cjs:["JS","code"],
  json:["JSON","json"],html:["HTML","markup"],htm:["HTML","markup"],xml:["XML","markup"],svg:["SVG","image"],
  css:["CSS","style"],scss:["SCSS","style"],less:["LESS","style"],md:["MD","text"],mdx:["MDX","text"],txt:["TXT","text"],
  yml:["YML","config"],yaml:["YML","config"],toml:["TOML","config"],ini:["INI","config"],env:["ENV","config"],
  py:["PY","code"],rs:["RS","code"],go:["GO","code"],java:["JAVA","code"],sql:["SQL","code"],sh:["SH","shell"],bash:["SH","shell"],zsh:["SH","shell"],ps1:["PS","shell"],cmd:["CMD","shell"],bat:["BAT","shell"],
  png:["IMG","image"],jpg:["IMG","image"],jpeg:["IMG","image"],gif:["IMG","image"],webp:["IMG","image"],lock:["LOCK","config"]
};

export default function FileTypeIcon({path,size=16}) {
  const name=String(path||"").split(/[\\/]/).at(-1)||"";
  const lower=name.toLowerCase();
  if(["dockerfile","makefile","justfile"].includes(lower))return <span aria-hidden="true" className="file-type file-type-config" style={{width:size,height:size,fontSize:size-8}}>CFG</span>;
  const extension=lower.includes(".")?lower.split(".").at(-1):"";
  const [label,kind]=extensions[extension]||[];
  if(kind==="json")return <FileJson aria-hidden="true" size={size} className="json-icon"/>;
  if(label)return <span aria-hidden="true" className={`file-type file-type-${kind}`} style={{width:size+4,height:size,fontSize:Math.max(8,size-8)}}>{label}</span>;
  return extension?<FileCode2 aria-hidden="true" size={size} className="generic"/>:<FileText aria-hidden="true" size={size} className="generic"/>;
}
