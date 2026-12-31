export function sensitiveName(name) {
  return /PASSWORD|PASSWD|TOKEN|SECRET|CREDENTIAL|PRIVATE_KEY|API_KEY|ACCESS_KEY/i.test(name);
}
export function parseRunProfile(form) {
  const args=JSON.parse(form.args||"[]"),env=JSON.parse(form.env||"{}"),secrets=JSON.parse(form.secrets||"{}");
  if(!form.name.trim()||!form.executable.trim())throw Error("Name and executable are required.");
  if(!Array.isArray(args)||args.some(a=>typeof a!=="string"))throw Error("Arguments must be a JSON array of strings.");
  const key=/^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
  for(const obj of [env,secrets])if(!obj||typeof obj!=="object"||Array.isArray(obj))throw Error("Environment and secrets must be JSON objects.");
  if(Object.entries(env).some(([k,v])=>!key.test(k)||sensitiveName(k)||typeof v!=="string"||Object.hasOwn(secrets,k)))
    throw Error("Use secret references for sensitive variables. Environment values must be strings.");
  if(Object.entries(secrets).some(([k,v])=>!key.test(k)||typeof v!=="string"||!/^[-\w.]{1,128}$/.test(v)))
    throw Error("Secret references must be valid names.");
  if(!form.cwd.trim()||/^(?:[\/\\]|[A-Za-z]:)|(?:^|[\/\\])\.\.(?:[\/\\]|$)/.test(form.cwd))
    throw Error("Working directory must be relative to the worktree.");
  return {name:form.name.trim(),kind:form.kind,manager:form.manager||"custom",executable:form.executable.trim(),args,cwd:form.cwd.trim(),env,secrets};
}
export function profileForm(profile={}) {
  return {name:profile.name||"",kind:profile.kind||"build",manager:profile.manager||"custom",executable:profile.executable||"",cwd:profile.cwd||".",
    args:JSON.stringify(profile.args||[],null,2),env:JSON.stringify(profile.env||{},null,2),
    secrets:JSON.stringify(profile.secrets||{},null,2)};
}
