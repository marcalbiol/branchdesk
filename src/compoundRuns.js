import {sensitiveName} from "./runProfileModel.js";

export function validateCompound(form,profiles) {
  const env=typeof form.env==="string"?JSON.parse(form.env||"{}"):form.env;
  if(!form.name?.trim()||!env||typeof env!=="object"||Array.isArray(env))throw Error("Name and environment are required.");
  if(Object.entries(env).some(([k,v])=>!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)||sensitiveName(k)||typeof v!=="string"))
    throw Error("Use non-sensitive environment values. Store secrets in individual profiles.");
  if(!["sequential","parallel"].includes(form.mode)||!form.steps?.length)throw Error("Select at least one service.");
  const ids=new Set(), ports=new Set();
  const steps=form.steps.map(s=>{
    if(!profiles.some(p=>p.id===s.profileId)||ids.has(s.profileId))throw Error("Invalid or duplicate service.");
    ids.add(s.profileId);
    const port=s.port===""||s.port==null?null:Number(s.port);
    if(port!==null&&(!Number.isInteger(port)||port<1||port>65535||ports.has(port)))throw Error("Invalid or duplicate readiness port.");
    if(port!==null)ports.add(port);
    return {profileId:s.profileId,port};
  });
  return {name:form.name.trim(),mode:form.mode,env,steps};
}

// Each service is stopped if any startup or readiness check fails.
export async function launchCompound(group,{start,stop,probe,snapshot,sleep,notify,cancelled}) {
  const started=[];
  async function launch(step) {
    if(cancelled())throw Error("Startup cancelled.");
    if(step.port&&await probe(step.port))throw Error("Port "+step.port+" is already in use.");
    if(cancelled())throw Error("Startup cancelled.");
    const id=await start(step.profileId,group.env);
    started.push(id);notify(id,"starting");
    if(step.port) {
      let ready=false;
      for(let attempt=0;attempt<60;attempt++){
        if(cancelled())throw Error("Startup cancelled.");
        if((await snapshot(id)).finished)throw Error("Service exited before becoming ready.");
        if(await probe(step.port)){ready=true;break;}
        await sleep(500);
      }
      if(!ready)throw Error("Readiness timed out on port "+step.port+".");
    }
    notify(id,"ready");
  }
  try {
    if(group.mode==="parallel"){
      const results=await Promise.allSettled(group.steps.map(launch));
      const failure=results.find(r=>r.status==="rejected");if(failure)throw failure.reason;
    }else for(const step of group.steps)await launch(step);
    if(cancelled())throw Error("Startup cancelled.");
    return started;
  }catch(error){
    await Promise.allSettled(started.map(stop));
    throw error;
  }
}
