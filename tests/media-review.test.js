import test from "node:test";
import assert from "node:assert/strict";
import {isMediaPath} from "../src/mediaReview.js";
test("only supported passive image and PDF extensions request media previews",()=>{
  for(const path of ["a.PNG","docs/a.pdf","photo.jpeg","a.webp","a.gif"])assert.equal(isMediaPath(path),true);
  for(const path of ["a.svg","a.html","a.pdf.exe","a.txt"])assert.equal(isMediaPath(path),false);
});
