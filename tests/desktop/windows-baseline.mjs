import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { cpus, totalmem, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");
const root = mkdtempSync(join(tmpdir(), "Branchdesk baseline "));
const output = resolve(".branchdesk/validation/MAR-15");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "empty"),
  GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "file" });
const git = (path, ...args) => execFileSync("git", ["-C", path, ...args],
  { env, encoding: "utf8", stdio: "pipe", timeout: 120000 }).trim();
const write = (path, text) => writeFileSync(path, text, "utf8");
const exe = process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/release/branchdesk.exe");
const count = Number(process.argv[2] || 20);
if (![4, 20].includes(count)) throw Error("Choose 4 or 20 projects");
const result = { machine: { cpu: cpus()[0]?.model, logicalCpus: cpus().length,
  ramBytes: totalmem(), windows: release(), node: process.version,
  git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
  revision: git(process.cwd(), "rev-parse", "HEAD") }, scenarios: {} };

function memory(pid) {
  const command = [
    "$all = @(Get-CimInstance Win32_Process)",
    "$ids = [System.Collections.Generic.HashSet[int]]::new()",
    "[void]$ids.Add(" + pid + ")",
    "do { $added = $false; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId) -and $ids.Add([int]$p.ProcessId)) { $added = $true } } } while ($added)",
    "$p = @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)",
    "@{ workingSet = ($p | Measure-Object WorkingSet64 -Sum).Sum; privateBytes = ($p | Measure-Object PrivateMemorySize64 -Sum).Sum; cpuSeconds = ($p | Measure-Object CPU -Sum).Sum; processes = $p.Count } | ConvertTo-Json -Compress"
  ].join("; ");
  return JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command],
    { encoding: "utf8", timeout: 30000 }));
}
async function port() {
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const n = server.address().port;
  await new Promise(ok => server.close(ok));
  return n;
}
function stats(values) {
  const a = [...values].sort((x, y) => x - y), n = a.length;
  return { samplesMs: values, p50Ms: (a[Math.floor((n - 1) / 2)] + a[Math.ceil((n - 1) / 2)]) / 2,
    p95Ms: a[Math.ceil(n * .95) - 1] };
}
async function measure(fn) {
  const start = performance.now();
  await fn();
  return performance.now() - start;
}
let child, browser;
const watchdog = setTimeout(() => {
  console.error("Baseline exceeded 20 minutes");
  if (child && child.exitCode === null) child.kill();
  process.exit(1);
}, 1200000);
try {
  mkdirSync(output, { recursive: true });
  const seed = join(root, "seed");
  mkdirSync(seed);
  git(seed, "init", "-b", "main");
  for (const [key, value] of Object.entries({ "user.name": "Fixture", "user.email": "fixture@example.invalid",
    "commit.gpgSign": "false", "core.autocrlf": "false", "core.hooksPath": join(root, "no-hooks") }))
    git(seed, "config", "--local", key, value);
  write(join(seed, "fixture.txt"), "base\n");
  git(seed, "add", "."); git(seed, "commit", "-m", "fixture");
  const projects = [];
  for (let i = 0; i < 20; i++) {
    const name = "Project " + String(i).padStart(2, "0"), path = join(root, name).replaceAll("\\", "/");
    git(root, "clone", "--no-hardlinks", seed, path);
    write(join(path, "fixture.txt"), "only " + name + "\n");
    projects.push({ path, name, context: {} });
  }
  const large = projects[19].path;
  mkdirSync(join(large, "files"));
  for (let i = 0; i < 1500; i++) write(join(large, "files", "file-" + i + ".txt"), "line " + i + "\n");
  write(join(large, "large.txt"), Array.from({ length: 5000 }, (_, i) => "line " + i).join("\n") + "\n");
  git(large, "add", "."); git(large, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgSign=false", "-c", "core.hooksPath=" + join(root, "no-hooks"), "commit", "-m", "large fixture");
  write(join(large, "large.txt"), Array.from({ length: 5000 }, (_, i) => i % 10 ? "line " + i : "changed " + i).join("\n") + "\n");
  const debug = await port(), start = performance.now();
  child = spawn(exe, [], { env: { ...env, WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + debug }, stdio: ["ignore", "ignore", "pipe"] });
  child.stderr.on("data", data => process.stderr.write(data));
  child.on("exit", (code, signal) => console.log("Desktop exited", code, signal));
  for (let i = 0; i < 120 && !browser; i++) {
    try { browser = await chromium.connectOverCDP("http://127.0.0.1:" + debug, { timeout: 1000 }); }
    catch { if (child.exitCode !== null) throw Error("App exited " + child.exitCode); await sleep(500); }
  }
  assert(browser, "WebView2 connection failed");
  result.machine.webview = await browser.version();
  const page = browser.contexts()[0].pages()[0];
  page.on("crash", () => console.error("WebView page crashed"));
  browser.on("disconnected", () => console.log("WebView disconnected"));
  page.setDefaultTimeout(15000);
  await page.locator(".brand").waitFor({ timeout: 30000 });
  result.startupToHomeMs = performance.now() - start;
  const visible = async name => {
    await page.waitForFunction(name =>
      document.querySelector(".project-switcher .project-select-trigger")?.textContent === name &&
      document.querySelector(".diff-scroll")?.textContent.includes("only " + name),
      name, { timeout: 30000 });
  };
  const select = async name => {
    await page.locator(".project-tab-select").getByText(name, { exact: true }).click();
    await visible(name);
  };
  const invoke = (path, action, arg = "", value = "") => page.evaluate(
    args => window.__TAURI_INTERNALS__.invoke("git_request", args), { path, action, arg, value });
  {
    console.log("Starting scenario", count);
    await page.evaluate(projects => {
      localStorage.setItem("branchdesk.workspace", JSON.stringify({
        groups: [{ id: "local", label: "Local repositories", projects }], activeGroup: "local", activePath: projects[0].path
      }));
      localStorage.setItem("branchdesk.settings", JSON.stringify({ projectNavigation: "tabs", refreshSeconds: 0 }));
    }, projects.slice(0, count));
    await page.reload(); await visible(projects[0].name);
    console.log("Workspace restored", count);
    const opening = [];
    for (let i = 0; i < 20; i++) {
      await page.getByTitle("Workspace home").click();
      await page.locator(".workspace-home").waitFor();
      opening.push(await measure(async () => {
        await page.locator(".home-project-open").getByText(projects[0].name, { exact: true }).click();
        await visible(projects[0].name);
      }));
    }
    console.log("Opening samples collected", count);
    // Warm both contexts before recording the 20 user-visible switches.
    await select(projects[1].name); await select(projects[0].name);
    const switches = [];
    for (let i = 0; i < 20; i++) switches.push(await measure(() => select(projects[i % 2 ? 0 : 1].name)));
    console.log("Switch samples collected", count);
    const status = [], diff = [], ipc = [], largeStatus = [], largeDiff = [];
    for (let i = 0; i < 20; i++) {
      status.push(await measure(() => invoke(projects[0].path, "status")));
      diff.push(await measure(() => invoke(projects[0].path, "content", "fixture.txt", "work")));
      ipc.push(await measure(() => page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:app|version"))));
      if (count === 20) {
        largeStatus.push(await measure(() => invoke(large, "status")));
        largeDiff.push(await measure(() => invoke(large, "content", "large.txt", "work")));
      }
    }
    console.log("IPC samples collected", count, "Starting idle interval");
    const before = memory(child.pid); await sleep(60000); const after = memory(child.pid);
    result.scenarios[count] = { restoreToVisibleDiff: stats(opening), switch: stats(switches), statusIpc: stats(status), contentIpc: stats(diff),
      versionIpc: stats(ipc), ...(count === 20 ? { largeStatusIpc: stats(largeStatus), largeContentIpc: stats(largeDiff) } : {}),
      idle: { seconds: 60, before, after, cpuOneCorePercent: (after.cpuSeconds - before.cpuSeconds) / 60 * 100 } };
    write(join(output, "results-" + count + ".json"), JSON.stringify(result, null, 2));
    console.log("Measured " + count + " projects", JSON.stringify(result.scenarios[count].switch));
  }
} finally {
  if (child && child.exitCode === null) { child.kill(); await sleep(2000); }
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
  clearTimeout(watchdog);
  // root is exclusively the directory returned by mkdtemp above.
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
