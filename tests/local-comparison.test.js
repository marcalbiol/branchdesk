import assert from "node:assert/strict";
import test from "node:test";
import {comparisonDiff,comparisonText} from "../src/localComparison.js";

test("comparison preserves selection and empty clipboard text exactly",()=>{
  assert.deepEqual(comparisonDiff(
    {label:"Selection in notes.txt",data:{modified:"  first\r\nsecond\n"}},
    {label:"Clipboard text",data:{modified:""}}
  ),{original:"  first\r\nsecond\n",modified:"",binary:false,tooLarge:false});
});

test("comparison rejects binary, oversized and excessive-line input",()=>{
  assert.throws(()=>comparisonText({binary:true},"Source"),/Source is binary/);
  assert.throws(()=>comparisonText({modified:"text\0"},"Clipboard text"),/Clipboard text is binary/);
  assert.throws(()=>comparisonText({tooLarge:true},"Target"),/2 MiB/);
  assert.throws(()=>comparisonText({modified:"ñ".repeat(1024*1024+1)},"Clipboard text"),/2 MiB/);
  assert.throws(()=>comparisonText({modified:"\n".repeat(64000)},"Source"),/line comparison limit/);
});
