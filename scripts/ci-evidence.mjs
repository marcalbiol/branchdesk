import {execFileSync} from "node:child_process";

const required = ["node", "build", "rust", "e2e", "ci-gate"];
export function repositoryFromRemote(remote) {
  const match = remote.trim().match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i);
  if (!match) throw Error("Origin must be a GitHub repository without embedded credentials.");
  return match[1];
}
export function validateRun(repo, sha, run, jobs) {
  if (!/^[a-f0-9]{40}$/i.test(sha) || run.head_sha !== sha ||
      run.repository?.full_name?.toLowerCase() !== repo.toLowerCase() ||
      run.path !== ".github/workflows/ci.yml" || !["push", "pull_request"].includes(run.event) ||
      run.status !== "completed" || run.conclusion !== "success")
    throw Error("CI must be a successful completed CI run for the exact repository and SHA.");
  for (const name of required) {
    const matches = jobs.filter(job => job.name === name);
    if (matches.length !== 1 || matches[0].status !== "completed" || matches[0].conclusion !== "success")
      throw Error("Required CI job missing or unsuccessful: " + name);
  }
  return true;
}
async function api(endpoint) {
  try {
    const url = new URL("https://api.github.com/" + endpoint);
    url.searchParams.set("_", String(Date.now()));
    const response = await fetch(url, {
      cache:"no-store",
      headers:{"Accept":"application/vnd.github+json", "User-Agent":"Branchdesk-validation"},
      signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw Error("GitHub API unavailable.");
    return await response.json();
  } catch {
    try {
      return JSON.parse(execFileSync("gh", ["api", endpoint], {encoding:"utf8", timeout:15000, stdio:["ignore","pipe","pipe"]}));
    } catch { throw Error("Cannot verify CI through GitHub. For private or rate-limited repositories authenticate GitHub CLI (gh)."); }
  }
}
export async function verifyCiRun(root, id, sha) {
  if (!/^\d+$/.test(id || "")) throw Error("Provide a numeric GitHub Actions run ID.");
  const remote = execFileSync("git", ["remote","get-url","origin"], {cwd:root, encoding:"utf8"});
  const repo = repositoryFromRemote(remote);
  const base = `repos/${repo}/actions/runs/${id}`;
  const run = await api(base);
  if (!Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) throw Error("Invalid CI attempt.");
  const jobs = await api(`${base}/attempts/${run.run_attempt}/jobs?per_page=100`);
  if (jobs.total_count !== jobs.jobs?.length) throw Error("CI job list is incomplete.");
  validateRun(repo, sha, run, jobs.jobs);
  return {sha, runId:id, attempt:run.run_attempt, runUrl:`https://github.com/${repo}/actions/runs/${id}`};
}
