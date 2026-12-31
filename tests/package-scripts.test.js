import test from "node:test";
import assert from "node:assert/strict";
import {scriptGutter,isPackageFile} from "../src/packageScripts.js";

test("only direct string scripts receive glyphs at their JSON property lines",()=>{
  const json=JSON.stringify({name:"scripts",nested:{scripts:{wrong:"x"}},
    scripts:{"dev server":"vite","ñ":"echo \"hi\"",nested:{wrong:"x"},bad:42}},null,2);
  const entries=scriptGutter(json);
  assert.deepEqual(entries.map(s=>s.name),["dev server","ñ"]);
  for(const entry of entries)assert.match(json.split("\n")[entry.line-1],new RegExp('"'+entry.name+'"'));
  assert.equal(isPackageFile("packages/app/package.json"),true);
  assert.equal(isPackageFile("package.json.bak"),false);
});
test("invalid, ambiguous and duplicate JSON properties do not produce misleading glyphs",()=>{
  assert.deepEqual(scriptGutter('{"scripts":{"dev":"x",}}'),[]);
  assert.deepEqual(scriptGutter('{"scripts":{"a":"x","b":"y"}}'),[]);
  assert.deepEqual(scriptGutter('{"scripts":{"old":"x"},"scripts":{"new":"y"}}').map(s=>s.name),["new"]);
  assert.deepEqual(scriptGutter('{\n"scripts":{\n"a":"x",\n"a":"y"\n}}'),[{name:"a",line:4}]);
});
