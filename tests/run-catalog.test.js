import assert from "node:assert/strict";
import test from "node:test";
import {runCatalog, matchingRuns, registeredPackages} from "../src/runCatalog.js";

test("catalog keeps homonymous scripts distinct and searches packages, preferences and profiles", () => {
  const packages = [
    {path:"package.json", scripts:["dev"], available:["npm"], manager:"npm"},
    {path:"apps/front/package.json", scripts:["dev"], available:["npm","pnpm"], manager:""}
  ];
  const recent = {id: JSON.stringify(["apps/front/package.json","dev"]), manager:"pnpm", favorite:true, label:"Frontend"};
  const profile = {id:"build", name:"Build binaries", cwd:"tools", manager:"cargo", executable:"cargo"};
  const catalog = runCatalog(packages,[recent],[profile]);
  assert.equal(matchingRuns(catalog,"dev").length,2);
  assert.equal(matchingRuns(catalog,"front pinned")[0].manager,"pnpm");
  assert.equal(matchingRuns(catalog,"cargo tools")[0].profile,profile);
  assert.deepEqual(matchingRuns(catalog,"unknown command"),[]);
});

test("registered packages are deduplicated and bounded", () => {
  const paths = Array.from({length: 12}, (_,index)=>`app${index}/package.json`);
  assert.deepEqual(registeredPackages(paths,paths[2]).slice(0,3),[paths[2],paths[0],paths[1]]);
  assert.equal(registeredPackages(paths,"another/package.json").length,12);
});
