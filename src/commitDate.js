export function formatCommitDate(value){
  if(typeof value!=="string")return "";
  const iso=value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return iso?`${iso[1]} ${iso[2]}`:value;
}
