import React,{useEffect,useState} from "react";
import {request} from "./api";

function MediaPane({repo,item,showHidden,sensitiveConfirmed}) {
  const [media,setMedia]=useState(null),[error,setError]=useState("");
  useEffect(()=>{
    let active=true;setMedia(null);setError("");
    request(repo.path,"project_file_media",item.path,JSON.stringify({
      revision:item.revision,showHidden:!!showHidden,sensitiveConfirmed:!!sensitiveConfirmed
    })).then(data=>{if(active)setMedia(data);}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;};
  },[repo.path,item.path,item.revision,showHidden,sensitiveConfirmed]);
  return <section className="media-pane"><header><b>{item.label}</b>
    {media&&<small>{media.mime} · {(media.size/1024).toFixed(1)} KiB</small>}</header>
    {error?<p role="alert">{error}</p>:!media?<p>Loading preview…</p>:
      media.mime==="application/pdf"?<iframe title={item.label+" PDF preview"} src={media.data}/>:
        <img src={media.data} alt={item.path} onError={()=>setError("The image could not be decoded.")}/>}
  </section>;
}
export default function MediaReview({repo,items,showHidden=false,sensitiveConfirmed=false}) {
  return <div className="media-review">{items.map((item,i)=><MediaPane key={i} {...{repo,item,showHidden,sensitiveConfirmed}}/>)}</div>;
}
