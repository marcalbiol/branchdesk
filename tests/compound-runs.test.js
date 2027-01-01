import test from "node:test";
import assert from "node:assert/strict";
import {validateCompound,launchCompound} from "../src/compoundRuns.js";
const profiles=[{id:"api"},{id:"web"}];
const group={name:"Dev",mode:"sequential",env:"{}",steps:[{profileId:"api",port:3000},{profileId:"web",port:4200}]};
test("compound validation rejects duplicate ports and sensitive environment values",()=>{
  assert.equal(validateCompound(group,profiles).steps[0].port,3000);
  assert.throws(()=>validateCompound({...group,env:'{"API_TOKEN":"x"}'},profiles));
  assert.throws(()=>validateCompound({...group,steps:[...group.steps,{profileId:"web",port:3000}]},profiles));
});
test("failed readiness stops already started services and preserves order",async()=>{
  const events=[];
  await assert.rejects(launchCompound(validateCompound(group,profiles),{
    start:async id=>{events.push("start "+id);return id;},
    stop:async id=>{events.push("stop "+id);},probe:async()=>false,
    snapshot:async()=>({finished:true}),sleep:async()=>{},notify:()=>{},cancelled:()=>false
  }),/exited/);
  assert.deepEqual(events,["start api","stop api"]);
});
test("port collisions prevent launching",async()=>{
  let started=false;
  await assert.rejects(launchCompound(validateCompound(group,profiles),{
    start:async()=>{started=true;},stop:async()=>{},probe:async()=>true,
    snapshot:async()=>({}),sleep:async()=>{},notify:()=>{},cancelled:()=>false
  }),/already in use/);
  assert.equal(started,false);
});
