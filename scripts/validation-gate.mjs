import {execFileSync, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const relevant = file => /^(src\/|src-tauri\/(?:src\/|capabilities\/|Cargo\.toml$|Cargo\.lock$|tauri\.conf\.json$|build\.rs$)|tests\/|scripts\/|index\.html$|playwright\.config\.js$|vite\.config\.js$|package\.json$|pnpm-lock\.yaml$)/.test(file);
const digest = value => createHash("sha256").update(value).digest("hex");
function git(root, args) {
  return execFileSync("git", args, {cwd:root, encoding:"utf8", stdio:["ignore","pipe","pipe"]}).split("\0").filter(Boolean);
}

export function snapshot(root) {
  const files = [...new Set(git(root, ["ls-files","-z","--cached","--others","--exclude-standard"]))].filter(relevant).sort();
  const changed = [...git(root, ["diff","--name-only","-z","HEAD"]), ...git(root, ["ls-files","-z","--others","--exclude-standard"])]
    .filter(relevant);
  const hash = createHash("sha256");
  for (const file of files) {
    const full = path.join(root, file);
    hash.update(JSON.stringify([file, existsSync(full) ? digest(readFileSync(full)) : null]));
  }
  return {fingerprint:hash.digest("hex"), changed:[...new Set(changed)]};
}

function locations(root) {
  const dir = path.join(root, ".branchdesk", "validation");
  return {dir, report:path.join(dir, "report.json"), screenshots:path.join(dir, "screenshots")};
}
function screenshotDigest(dir) {
  const names = ["dark.png", "light.png", "narrow.png"];
  return digest(Buffer.concat(names.map(name => readFileSync(path.join(dir, name)))));
}
function readReport(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}
function hookEvent() {
  try { return JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { return {}; }
}
function turnFile(loc, event) {
  return event.session_id && event.turn_id
    ? path.join(loc.dir, "turns", digest(JSON.stringify([event.session_id, event.turn_id])) + ".json")
    : null;
}
export function isValidated(state, report, screenshotsHash) {
  return !!report && report.fingerprint === state.fingerprint &&
    report.status === "reviewed" && !!report.review && !!screenshotsHash &&
    report.screenshotsHash === screenshotsHash;
}

function main(mode, args) {
  const root = execFileSync("git", ["rev-parse","--show-toplevel"], {encoding:"utf8"}).trim();
  const loc = locations(root);
  const state = snapshot(root);
  if (mode === "start") {
    const event = hookEvent();
    const file = turnFile(loc, event);
    if (file) {
      mkdirSync(path.dirname(file), {recursive:true});
      try {
        writeFileSync(file, JSON.stringify({fingerprint:state.fingerprint}), {flag:"wx"});
      } catch (error) {
        // A follow-up prompt in the same turn must keep the original snapshot.
        if (error.code !== "EEXIST") throw error;
      }
    }
    process.stdout.write("{}");
    return;
  }

  const report = readReport(loc.report);
  let screenshotsHash = null;
  try { screenshotsHash = screenshotDigest(loc.screenshots); } catch {}

  if (mode === "stop") {
    const event = hookEvent();
    const file = turnFile(loc, event);
    const baseline = file ? readReport(file) : null;
    const needsValidation = baseline?.fingerprint
      ? baseline.fingerprint !== state.fingerprint
      : state.changed.length > 0;
    if (!needsValidation || isValidated(state, report, screenshotsHash)) {
      process.stdout.write("{}");
      return;
    }
    const reason = "Branchdesk has app changes without current reviewed E2E evidence. Run pnpm validate:app, inspect the screenshots and affected flows, then run pnpm validate:review -- \"describe what was inspected\". Report any real blocker explicitly.";
    // Continue once per turn to avoid an endless loop when the environment blocks testing.
    process.stdout.write(JSON.stringify(event.stop_hook_active
      ? {systemMessage:"App validation remains unverified. Report the blocker and do not claim a pass."}
      : {decision:"block", reason}));
    return;
  }
  mkdirSync(loc.dir, {recursive:true});
  const save = data => writeFileSync(loc.report, JSON.stringify(data, null, 2) + "\n");
  if (mode === "run") {
    const workers = Number(process.env.BRANCHDESK_TEST_WORKERS ?? "2");
    if (!Number.isSafeInteger(workers) || workers < 1)
      throw Error("BRANCHDESK_TEST_WORKERS must be a positive integer.");
    const cli = require.resolve("@playwright/test/cli");
    const evidence = {fingerprint:state.fingerprint, workers};
    save({status:"running", ...evidence});
    const result = spawnSync(process.execPath, [cli,"test","--workers",String(workers),"--output",path.join(loc.dir,"playwright-results")], {
      cwd:root, stdio:"inherit",
      env:{...process.env, BRANCHDESK_CAPTURE_VISUAL:"1"}
    });
    if (result.error || result.status !== 0) throw Error("Playwright failed: " + (result.error?.message || result.status));
    if (snapshot(root).fingerprint !== state.fingerprint) throw Error("App files changed during validation; rerun.");
    save({status:"tests-passed", ...evidence,
      screenshotsHash:screenshotDigest(loc.screenshots), time:new Date().toISOString()});
    console.log("Tests passed. Inspect screenshots in .branchdesk/validation/screenshots and the affected flows, then run pnpm validate:review -- \"your review\".");
  } else if (mode === "review") {
    const review = args.join(" ").trim();
    if (!review || report?.status !== "tests-passed" || report.fingerprint !== state.fingerprint ||
        !screenshotsHash || report.screenshotsHash !== screenshotsHash)
      throw Error("Run pnpm validate:app first and provide a description of the visual review.");
    save({...report, status:"reviewed", review, time:new Date().toISOString()});
    console.log("Visual review recorded for the current app files.");
  } else throw Error("Expected run, review or stop.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(process.argv[2], process.argv.slice(3).filter(a => a !== "--")); }
  catch (error) {
    if (process.argv[2] === "stop") {
      process.stdout.write(JSON.stringify({systemMessage:"Validation gate could not check the workspace: " + error.message}));
    } else {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
