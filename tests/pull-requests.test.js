import test from "node:test";
import assert from "node:assert/strict";
import {detectPullRequestRepository,normalizePullRequests,pullRequestEndpoint} from "../src/pullRequestApi.js";

test("detects GitHub and Bitbucket remotes without leaking credentials",()=>{
  assert.deepEqual(detectPullRequestRepository([{name:"origin",url:"git@github.com:team/repo.git"}]),
    {host:"github",workspace:"team",repository:"repo",remote:"origin"});
  assert.equal(detectPullRequestRepository([{url:"https://user:token@bitbucket.org/workspace/project.git"}]).host,"bitbucket");
  assert.equal(detectPullRequestRepository([{url:"https://example.com/team/repo.git"}]),null);
});
test("normalizes reviewers for provider search",()=>{
  assert.deepEqual(normalizePullRequests({host:"github"},[{number:1,requested_reviewers:[{login:"ana"}]}])[0].reviewers,["ana"]);
  assert.deepEqual(normalizePullRequests({host:"bitbucket"},{values:[{id:2,participants:[
    {role:"REVIEWER",user:{display_name:"Ana"}},{role:"PARTICIPANT",user:{display_name:"Other"}}
  ]}]} )[0].reviewers,["Ana"]);
});

test("builds provider state endpoints and normalizes pull request records",()=>{
  const github={host:"github",workspace:"team",repository:"repo"};
  assert.equal(pullRequestEndpoint(github,"merged"),"https://api.github.com/repos/team/repo/pulls?state=merged&per_page=50");
  assert.equal(pullRequestEndpoint({host:"bitbucket",workspace:"team space",repository:"repo"},"closed"),
    "https://api.bitbucket.org/2.0/repositories/team%20space/repo/pullrequests?state=DECLINED&pagelen=50");
  assert.equal(normalizePullRequests(github,[{number:8,title:"Ship",user:{login:"ana"},head:{ref:"topic"},base:{ref:"main"},state:"closed",merged_at:"2026-01-01"}])[0].state,"MERGED");
});
