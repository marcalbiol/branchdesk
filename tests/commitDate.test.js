import test from "node:test";
import assert from "node:assert/strict";
import {formatCommitDate} from "../src/commitDate.js";

test("formats ISO commit timestamps with date and minute precision",()=>{
  assert.equal(formatCommitDate("2026-12-30T14:37:52+01:00"),"2026-12-30 14:37");
});

test("keeps legacy and example commit dates readable",()=>{
  assert.equal(formatCommitDate("Dec 26"),"Dec 26");
  assert.equal(formatCommitDate("today"),"today");
  assert.equal(formatCommitDate(undefined),"");
});
