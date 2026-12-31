import test from "node:test";
import assert from "node:assert/strict";
import {parseRunProfile,profileForm} from "../src/runProfileModel.js";

test("profiles keep arguments separate and store only secret references",()=>{
  const form={...profileForm(),name:"Build",executable:"tool",args:'["two words","ñ"]',
    env:'{"MODE":"test"}',secrets:'{"API_TOKEN":"build-token"}'};
  const profile=parseRunProfile(form);
  assert.deepEqual(profile.args,["two words","ñ"]);
  assert.deepEqual(profile.secrets,{API_TOKEN:"build-token"});
  assert.throws(()=>parseRunProfile({...form,env:'{"API_TOKEN":"value"}'}));
  assert.throws(()=>parseRunProfile({...form,cwd:"../outside"}));
  assert.throws(()=>parseRunProfile({...form,args:'"bad"'}));
});
