import test from "node:test";
import assert from "node:assert/strict";
import {changeSavedFilter} from "../src/savedHistoryFilters.js";
test("saved filters are independent and can be renamed, updated and removed",()=>{
  const filters={reference:"refs/heads/topic",path:"docs"};
  const rows=changeSavedFilter([],"add",{id:"one",name:"Docs",filters});
  filters.path="src";
  assert.equal(rows[0].filters.path,"docs");
  assert.throws(()=>changeSavedFilter(rows,"add",{id:"two",name:"docs",filters}));
  const renamed=changeSavedFilter(rows,"rename",{id:"one",name:"Review"});
  const updated=changeSavedFilter(renamed,"update",{id:"one",filters});
  assert.equal(updated[0].filters.path,"src");
  assert.deepEqual(changeSavedFilter(updated,"delete",{id:"one"}),[]);
});
