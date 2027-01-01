import {exceedsLineLimit,MAX_PREVIEW_LINES} from "./diff.js";

export function comparisonText(data,label) {
  if(data.binary||data.modified?.includes("\0"))throw Error(`${label} is binary.`);
  const text=data.modified??"";
  if(data.tooLarge||text.length>2*1024*1024||new TextEncoder().encode(text).length>2*1024*1024)
    throw Error(`${label} exceeds the 2 MiB comparison limit.`);
  if(exceedsLineLimit(text))throw Error(`${label} exceeds the ${MAX_PREVIEW_LINES.toLocaleString()} line comparison limit.`);
  return text;
}

export function comparisonDiff(source,target) {
  return {
    original:comparisonText(source.data,source.label),
    modified:comparisonText(target.data,target.label),
    binary:false,tooLarge:false
  };
}
