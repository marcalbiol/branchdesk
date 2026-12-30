import test from "node:test";
import assert from "node:assert/strict";
import {updateNamedLayouts} from "../src/namedLayouts.js";

test("named layouts retain independent snapshots",()=>{
  const layout={navOrder:["files","history"]},panels={"branchdesk.panel.files":{dockSize:200}};
  const rows=updateNamedLayouts([],"add",{id:"one",name:"Review",layout,panels});
  assert.throws(()=>updateNamedLayouts(rows,"add",{id:"two",name:"review",layout,panels}));
  const renamed=updateNamedLayouts(rows,"rename",{id:"one",name:"Files"});
  assert.equal(renamed[0].name,"Files");
  assert.deepEqual(updateNamedLayouts(renamed,"delete",{id:"one"}),[]);
});
