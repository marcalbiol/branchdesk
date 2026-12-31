import {spawnSync} from "node:child_process";
import {appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";

const commands = {
  node:["pnpm", "test"],
  build:["pnpm", "build"],
  rust:["cargo", "test", "--locked", "--manifest-path", "src-tauri/Cargo.toml"],
  e2e:["pnpm", "exec", "playwright", "test", "--reporter=json"]
};

export function redact(text) {
  return text.replace(/(https?:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{12,})\b/g, "[redacted]")
    .replace(/((?:authorization|password|token|secret|api[_-]?key)\s*[:=]\s*)(?:Bearer\s+|Basic\s+)?[^\s,;]+/gi, "$1[redacted]");
}

export function countTests(suite, output, json) {
  if (suite === "node") {
    const matches = [...output.matchAll(/^(?:#|ℹ) tests (\d+)\s*$/gm)];
    return matches.length ? Number(matches.at(-1)[1]) : null;
  }
  if (suite === "rust") {
    const matches = [...output.matchAll(/test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed;/g)];
    return matches.length ? matches.reduce((n, m) => n + Number(m[1]) + Number(m[2]), 0) : null;
  }
  if (suite === "e2e" && json?.stats) {
    const {expected, unexpected, flaky} = json.stats;
    return [expected, unexpected, flaky].every(Number.isFinite) ? expected + unexpected + flaky : null;
  }
  return null;
}

function run(suite) {
  if (!Object.hasOwn(commands, suite)) throw Error("Expected node, build, rust or e2e.");
  const dir = path.resolve(".branchdesk/ci");
  mkdirSync(dir, {recursive:true});
  const jsonFile = path.join(dir, "e2e.json");
  rmSync(jsonFile, {force:true});
  const [command, ...args] = commands[suite];
  const start = Date.now();
  const result = spawnSync(command, args, {
    encoding:"utf8", maxBuffer:64 * 1024 * 1024,
    shell:process.platform === "win32" && command === "pnpm",
    env:{...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME:jsonFile}
  });
  const seconds = Math.max(1, Math.ceil((Date.now() - start) / 1000));
  let output = (result.stdout || "") + "\n" + (result.stderr || "");
  let json;
  try { json = JSON.parse(readFileSync(jsonFile, "utf8")); } catch {}
  rmSync(jsonFile, {force:true});
  const count = countTests(suite, output, json);
  const passed = !result.error && result.status === 0 && (suite === "build" || (count !== null && count > 0));
  const summary = {suite, result:passed ? "success" : "failure", count, seconds};
  writeFileSync(path.join(dir, suite + ".json"), JSON.stringify(summary) + "\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `count=${count ?? ""}\nseconds=${seconds}\n`);
  if (!passed) {
    const errors = (json?.suites || []).flatMap(function collect(suite) {
      return [...(suite.specs || []).flatMap(spec => (spec.tests || []).flatMap(test => (test.results || []).flatMap(r => (r.errors || []).map(e => e.message || "")))), ...(suite.suites || []).flatMap(collect)];
    });
    const details = redact([output, ...errors, ...(json?.errors || []).map(e => e.message || ""), result.error?.message].filter(Boolean).join("\n") || "Suite failed without output.");
    writeFileSync(path.join(dir, suite + ".log"), details);
    console.error(details.split("\n").slice(-60).join("\n"));
  }
  console.log(`${suite}: ${summary.result}, tests=${count ?? "n/a"}, ${seconds}s`);
  if (!passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { run(process.argv[2]); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
