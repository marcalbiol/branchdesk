import test from "node:test";
import assert from "node:assert/strict";
import {toolConfig} from "../src/externalTools.js";
test("external tool arguments remain separate and reject shell strings",()=>{
  assert.deepEqual(toolConfig(" C:/Program Files/editor.exe ",'["{file}","--line","{line}"]'),
    {executable:"C:/Program Files/editor.exe",args:["{file}","--line","{line}"]});
  assert.throws(()=>toolConfig("editor",'{"args":"file"}'));
  assert.throws(()=>toolConfig("editor","--goto file"));
});
