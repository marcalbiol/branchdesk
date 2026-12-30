const hiddenFolders=new Set(["node_modules","dist","target","build",".next",".cache","coverage"]);
export function isHiddenPath(path) {
  return path.split(/[\\/]/).some(part=>hiddenFolders.has(part.toLowerCase()));
}
export function isSensitivePath(path) {
  const parts=path.toLowerCase().split(/[\\/]/),name=parts.at(-1)||"";
  if(parts.some(part=>part===".ssh"||part===".gnupg"))return true;
  if([".example",".sample",".template"].some(ext=>name.endsWith(ext)))return false;
  return name===".env"||name.startsWith(".env.")||
    ["id_rsa","id_ed25519","id_ecdsa","id_dsa",".npmrc",".pypirc","credentials.json"].includes(name)||
    [".pem",".key",".p12",".pfx",".kdbx"].some(ext=>name.endsWith(ext));
}
