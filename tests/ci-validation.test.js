import test from "node:test";
import assert from "node:assert/strict";
import {countTests, redact} from "../scripts/ci-suite.mjs";
import {repositoryFromRemote, validateRun} from "../scripts/ci-evidence.mjs";
import {isCiValidated} from "../scripts/validation-gate.mjs";

test("suite counts exclude skipped native and browser tests", () => {
  assert.equal(countTests("node", "# tests 12\n"), 12);
  assert.equal(countTests("node", "ℹ tests 47\n"), 47);
  assert.equal(countTests("rust", "test result: ok. 4 passed; 0 failed; 2 ignored;\ntest result: ok. 3 passed; 0 failed;"), 7);
  assert.equal(countTests("e2e", "", {stats:{expected:5, unexpected:1, flaky:1, skipped:3}}), 7);
  assert.equal(countTests("node", "no result"), null);
  assert.equal(countTests("build", ""), null);
});
test("failure output redacts credentials", () => {
  const output = redact("https://user:pass@example.com token=abc123 ghp_1234567890abcdef password=secret");
  for (const secret of ["user:pass", "abc123", "ghp_1234567890abcdef", "=secret"]) assert.ok(!output.includes(secret));
});
test("CI evidence requires all successful jobs for the exact run and commit", () => {
  const sha = "a".repeat(40), repo = "owner/branchdesk";
  const run = {head_sha:sha, repository:{full_name:repo}, path:".github/workflows/ci.yml",
    event:"pull_request", status:"completed", conclusion:"success"};
  const jobs = ["node","build","rust","e2e","ci-gate"].map(name => ({name, status:"completed", conclusion:"success"}));
  assert.equal(repositoryFromRemote("git@github.com:owner/branchdesk.git"), repo);
  assert.equal(repositoryFromRemote("https://github.com/owner/branchdesk.git"), repo);
  assert.throws(() => repositoryFromRemote("https://token@github.com/owner/branchdesk.git"));
  assert.equal(validateRun(repo, sha, run, jobs), true);
  assert.throws(() => validateRun(repo, "b".repeat(40), run, jobs));
  assert.throws(() => validateRun(repo, sha, {...run, status:"in_progress"}, jobs));
  assert.throws(() => validateRun(repo, sha, {...run, path:".github/workflows/other.yml"}, jobs));
  for (const conclusion of ["failure", "skipped", "cancelled", null]) {
    assert.throws(() => validateRun(repo, sha, run, jobs.map(j => j.name === "rust" ? {...j, conclusion} : j)));
  }
  assert.throws(() => validateRun(repo, sha, run, jobs.slice(1)));
  const state = {sha, fingerprint:"tree", clean:true};
  const evidence = {...state, status:"verified", runUrl:"https://github.com/owner/branchdesk/actions/runs/1"};
  assert.equal(isCiValidated(state, evidence), true);
  assert.equal(isCiValidated({...state, clean:false}, evidence), false);
  assert.equal(isCiValidated({...state, sha:"b".repeat(40)}, evidence), false);
  assert.equal(isCiValidated({...state, fingerprint:"other"}, evidence), false);
});
