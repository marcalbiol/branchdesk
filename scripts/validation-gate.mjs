import {execFileSync, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {verifyCiRun} from "./ci-evidence.mjs";
import {redact} from "./ci-suite.mjs";

const require = createRequire(import.meta.url);
const relevant = file => /^(src\/|src-tauri\/(?:src\/|capabilities\/|Cargo\.toml$|Cargo\.lock$|tauri\.conf\.json$|build\.rs$)|tests\/|scripts\/|\.github\/|\.agents\/|\.codex\/|AGENTS\.md$|index\.html$|playwright\.config\.js$|vite\.config\.js$|package\.json$|pnpm-lock\.yaml$)/.test(file);
const visual = file => /^(src\/.*\.(?:jsx|css)$|index\.html$|vite\.config\.js$)/.test(file);
const native = file => /^(src-tauri\/|src\/api\.js$|src\/useRepoWatch\.js$)/.test(file);
const digest = value => createHash("sha256").update(value).digest("hex");
function git(root, args) {
  return execFileSync("git", args, {cwd:root, encoding:"utf8", stdio:["ignore","pipe","pipe"]}).split("\0").filter(Boolean);
}
export function snapshot(root) {
  const files = [...new Set(git(root, ["ls-files","-z","--cached","--others","--exclude-standard"]))].filter(relevant).sort();
  const changed = [...git(root, ["diff","--name-only","-z","HEAD"]), ...git(root, ["ls-files","-z","--others","--exclude-standard"])].filter(relevant);
  const hash = createHash("sha256"), visualHash = createHash("sha256"), nativeHash = createHash("sha256");
  for (const file of files) {
    const full = path.join(root, file);
    const entry = JSON.stringify([file, existsSync(full) ? digest(readFileSync(full)) : null]);
    hash.update(entry);
    if (visual(file)) visualHash.update(entry);
    if (native(file)) nativeHash.update(entry);
  }
  return {
    fingerprint:hash.digest("hex"), visualFingerprint:visualHash.digest("hex"), nativeFingerprint:nativeHash.digest("hex"),
    changed:[...new Set(changed)],
    sha:git(root, ["rev-parse","HEAD"])[0]?.trim(),
    clean:git(root, ["status","--porcelain=v1","-z","--untracked-files=normal"]).length === 0
  };
}
function locations(root) {
  const dir = path.join(root, ".branchdesk", "validation");
  return {dir, report:path.join(dir, "report.json"), screenshots:path.join(dir, "screenshots"),
    focus:path.join(dir, "focus.json"), ci:path.join(dir, "ci.json")};
}
function screenshotDigest(dir) {
  return digest(Buffer.concat(["dark.png","light.png","narrow.png"].map(name => readFileSync(path.join(dir, name)))));
}
function readReport(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}
function hookEvent() {
  try { return JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { return {}; }
}
function turnFile(loc, event) {
  return event.session_id && event.turn_id
    ? path.join(loc.dir, "turns", digest(JSON.stringify([event.session_id, event.turn_id])) + ".json") : null;
}
export function isValidated(state, report, screenshotsHash) {
  return !!report && report.visualFingerprint === state.visualFingerprint &&
    report.status === "reviewed" && !!report.review && !!screenshotsHash && report.screenshotsHash === screenshotsHash;
}
export function isCiValidated(state, report) {
  return !!report && state.clean && report.status === "verified" && report.sha === state.sha &&
    report.fingerprint === state.fingerprint && !!report.runUrl;
}
function save(file, data) {
  mkdirSync(path.dirname(file), {recursive:true});
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
function focused(root, kind, args) {
  const commands = {
    node:[process.execPath, ["--test", ...args]],
    playwright:[process.execPath, [require.resolve("@playwright/test/cli"), "test", ...args]],
    native:["cargo", ["test","--locked","--manifest-path","src-tauri/Cargo.toml", ...args]],
    build:[process.execPath, [path.join(path.dirname(require.resolve("vite/package.json")), "bin", "vite.js"), "build"]]
  };
  if (!Object.hasOwn(commands, kind) || (["node","playwright"].includes(kind) && !args.length))
    throw Error("Use focus -- node <test files>, playwright <spec>, native [filter], or build.");
  const [command, commandArgs] = commands[kind];
  const result = spawnSync(command, commandArgs, {cwd:root, encoding:"utf8", maxBuffer:64*1024*1024});
  if (result.error || result.status !== 0) {
    console.error(redact((result.stdout || "") + "\n" + (result.stderr || result.error?.message || "")).split("\n").slice(-60).join("\n"));
    throw Error("Focused " + kind + " failed.");
  }
}
async function main(mode, args) {
  const root = execFileSync("git", ["rev-parse","--show-toplevel"], {encoding:"utf8"}).trim();
  const loc = locations(root);
  const state = snapshot(root);
  if (mode === "start") {
    const file = turnFile(loc, hookEvent());
    if (file) {
      mkdirSync(path.dirname(file), {recursive:true});
      try { writeFileSync(file, JSON.stringify(state), {flag:"wx"}); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    process.stdout.write("{}");
    return;
  }
  const report = readReport(loc.report);
  let screenshotsHash = null;
  try { screenshotsHash = screenshotDigest(loc.screenshots); } catch {}
  if (mode === "stop") {
    const event = hookEvent(), file = turnFile(loc, event);
    const baseline = file ? readReport(file) : null;
    const needsValidation = baseline ? baseline.fingerprint !== state.fingerprint : state.changed.length > 0;
    const needsVisual = baseline ? baseline.visualFingerprint !== state.visualFingerprint : state.changed.some(visual);
    const focus = readReport(loc.focus);
    const needsNative = baseline ? baseline.nativeFingerprint !== state.nativeFingerprint : state.changed.some(native);
    const ci = isCiValidated(state, readReport(loc.ci));
    const focusedCurrent = focus?.fingerprint === state.fingerprint;
    const tested = (focusedCurrent && focus.checks?.length > 0 && (!needsNative || focus.checks.includes("native"))) ||
      ci;
    if (!needsValidation || (tested && (!needsVisual || isValidated(state, report, screenshotsHash)))) {
      process.stdout.write("{}"); return;
    }
    const reason = "Branchdesk changes need current evidence. Run affected checks with pnpm validate:focus -- <kind> <args>, or import successful exact-SHA CI with pnpm validate:ci -- <run-id>. For visual changes run pnpm validate:app, inspect affected views and screenshots, then record the actual review with pnpm validate:review -- \"what was inspected\". Report blockers.";
    process.stdout.write(JSON.stringify(event.stop_hook_active
      ? {systemMessage:"Validation remains unverified. Report the blocker and do not claim a pass."}
      : {decision:"block", reason}));
    return;
  }
  if (mode === "focus") {
    const [kind, ...rest] = args;
    focused(root, kind, rest);
    if (snapshot(root).fingerprint !== state.fingerprint) throw Error("Files changed during validation.");
    const old = readReport(loc.focus);
    const checks = old?.fingerprint === state.fingerprint ? old.checks : [];
    save(loc.focus, {fingerprint:state.fingerprint, checks:[...new Set([...checks, kind])], time:new Date().toISOString()});
    console.log("Focused " + kind + " passed.");
  } else if (mode === "ci") {
    if (!state.clean) throw Error("CI evidence requires a clean committed tree.");
    const evidence = await verifyCiRun(root, args[0], state.sha);
    if (snapshot(root).sha !== state.sha || !snapshot(root).clean) throw Error("Tree changed during CI verification.");
    save(loc.ci, {...evidence, status:"verified", fingerprint:state.fingerprint});
    console.log("Verified CI " + evidence.runUrl);
  } else if (mode === "run") {
    const cli = require.resolve("@playwright/test/cli");
    save(loc.report, {status:"running", visualFingerprint:state.visualFingerprint});
    rmSync(loc.screenshots, {recursive:true, force:true});
    const result = spawnSync(process.execPath, [cli,"test","visual-review.spec.js","--workers","1"], {
      cwd:root, encoding:"utf8", maxBuffer:64*1024*1024,
      env:{...process.env, BRANCHDESK_CAPTURE_VISUAL:"1"}
    });
    if (result.error || result.status !== 0) {
      console.error(redact((result.stdout || "") + "\n" + (result.stderr || "")).split("\n").slice(-60).join("\n"));
      throw Error("Visual capture failed.");
    }
    if (snapshot(root).visualFingerprint !== state.visualFingerprint) throw Error("Views changed during capture.");
    save(loc.report, {status:"tests-passed", scope:"visual-capture", visualFingerprint:state.visualFingerprint,
      screenshotsHash:screenshotDigest(loc.screenshots), time:new Date().toISOString()});
    console.log("Visual capture passed. Inspect affected views and screenshots, then record the actual review.");
  } else if (mode === "review") {
    const review = args.join(" ").trim();
    if (!review || report?.status !== "tests-passed" || report.scope !== "visual-capture" ||
        report.visualFingerprint !== state.visualFingerprint || !screenshotsHash || report.screenshotsHash !== screenshotsHash)
      throw Error("Run pnpm validate:app first and describe the actual visual review.");
    save(loc.report, {...report, status:"reviewed", review, time:new Date().toISOString()});
    console.log("Visual review recorded.");
  } else throw Error("Expected start, stop, focus, ci, run or review.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await main(process.argv[2], process.argv.slice(3).filter(a => a !== "--")); }
  catch (error) {
    if (process.argv[2] === "stop") process.stdout.write(JSON.stringify({systemMessage:"Validation gate could not check the workspace: " + error.message}));
    else { console.error(error.message); process.exitCode = 1; }
  }
}
