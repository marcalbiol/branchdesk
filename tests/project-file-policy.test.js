import test from "node:test";
import assert from "node:assert/strict";
import {isHiddenPath,isSensitivePath} from "../src/projectFilePolicy.js";

test("heavy folders and sensitive files are classified by path",()=>{
  assert.equal(isHiddenPath("src/node_modules/pkg/file.js"),true);
  assert.equal(isHiddenPath("src/building/file.js"),false);
  for(const path of [".env",".env.production","keys/private.PEM",".ssh/config","id_ed25519",".npmrc"])
    assert.equal(isSensitivePath(path),true,path);
  for(const path of [".env.example",".env.sample","docs/key.pem.template","src/config.js"])
    assert.equal(isSensitivePath(path),false,path);
});
