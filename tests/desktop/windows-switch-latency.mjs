import { chromium, expect } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { cpus, release, tmpdir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

if (process.platform !== "win32") throw Error("Windows WebView2 is required");

const exe = process.env.BRANCHDESK_RELEASE_EXE || resolve("src-tauri/target/release/branchdesk.exe");
const executableSha256 = createHash("sha256").update(readFileSync(exe)).digest("hex");
const root = mkdtempSync(join(tmpdir(), "Branchdesk switch latency "));
const output = resolve(".branchdesk/validation/MAR-79/results.json");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: join(root, "empty"),
  GIT_ALLOW_PROTOCOL: "file",
  GIT_TERMINAL_PROMPT: "0",
});
const git = (path, ...args) => execFileSync("git", ["-C", path, ...args],
  { env, encoding: "utf8", stdio: "pipe", timeout: 60000 }).trim();
const file = "fixture.txt";
const warmupSwitches = 4;
const measuredSwitches = 40;
let child, browser;

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const p50Ms = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { p50Ms, p95Ms: sorted[Math.ceil(sorted.length * .95) - 1] };
}

async function observeSwitch(page, project, marker) {
  const title = project.path + " · " + project.branch;
  const button = page.getByTitle(title, { exact: true });
  await button.evaluate((tab, { project, marker }) => {
    // Measure both ends in the WebView, so CDP transport and Playwright's
    // pre-click actionability checks aren't part of the interval.
    window.branchdeskSwitchSample = new Promise((resolve, reject) => {
      tab.addEventListener("click", event => {
        if (!event.isTrusted) {
          reject(Error("Expected a trusted project-tab click"));
          return;
        }
        const start = performance.now();
        let frame, summaryMs, summaryKind, confirmedMs;
        const timeout = setTimeout(() => {
          cancelAnimationFrame(frame);
          reject(Error("Timed out waiting for the confirmed branch and unique diff for " + project.name));
        }, 20000);
        const check = () => {
          const elapsed = performance.now() - start;
          const opening = document.querySelector(".opening-summary");
          const expected = "Opening " + project.name + "… Last seen: " + project.branch + " · 1 changed";
          if (summaryMs === undefined && opening?.textContent.replace(/\s+/g, " ").trim() === expected &&
              opening.getClientRects().length) {
            summaryMs = elapsed;
            summaryKind = "lastSeen";
          }
          const active = document.querySelector(".project-tab-select[aria-current='page']");
          const projectName = document.querySelector(".project-switcher .project-select-trigger");
          const branch = document.querySelector(".context-branch span");
          const confirmed = active?.title === tab.title && projectName?.title === project.name &&
            branch?.textContent === project.branch && branch.getClientRects().length &&
            document.querySelector(".context-changes")?.textContent === "1 changed";
          if (confirmed) {
            confirmedMs ??= elapsed;
            if (summaryMs === undefined) {
              summaryMs = elapsed;
              summaryKind = "confirmed";
            }
            const lines = [...document.querySelectorAll(".diff-scroll code")];
            const changed = lines.find(line => line.textContent.startsWith("switch-sample:"));
            if (changed && changed.textContent !== marker) {
              clearTimeout(timeout);
              reject(Error("Confirmed checkout displayed a stale diff: " + changed.textContent));
              return;
            }
            if (changed?.getClientRects().length) {
              clearTimeout(timeout);
              resolve({ summaryMs, summaryKind, confirmedMs, updatedDiffMs: elapsed });
              return;
            }
          }
          frame = requestAnimationFrame(check);
        };
        frame = requestAnimationFrame(check);
      }, { capture: true, once: true });
    });
  }, { project, marker });
  await button.click();
  return page.evaluate(() => window.branchdeskSwitchSample);
}

try {
  const a = join(root, "Primary"), b = join(root, "Linked");
  git(root, "init", "-b", "main", a);
  for (const [key, value] of Object.entries({
    "user.name": "Fixture", "user.email": "fixture@example.invalid",
    "commit.gpgSign": "false", "core.hooksPath": join(root, "no-hooks"),
  })) git(a, "config", "--local", key, value);
  writeFileSync(join(a, file), "base\n");
  git(a, "add", file);
  git(a, "commit", "-m", "Latency fixture");
  git(a, "worktree", "add", "-b", "topic", b);
  const projects = [[a, "Primary", "main"], [b, "Linked", "topic"]].map(([path, name, branch]) => ({
    path: git(path, "rev-parse", "--show-toplevel"), name, branch,
  }));
  for (const project of projects) writeFileSync(join(project.path, file), "switch-sample:" + project.name + ":initial\n");

  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  child = spawn(exe, [], {
    env: { ...env, WEBVIEW2_USER_DATA_FOLDER: join(root, "profile"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port },
    stdio: ["ignore", "ignore", "inherit"],
  });
  let spawnError;
  child.once("error", error => { spawnError = error; });
  for (let attempt = 0; attempt < 120 && !browser; attempt++) {
    try { browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { timeout: 1000 }); }
    catch {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) throw Error("Desktop exited with code " + child.exitCode);
      await sleep(500);
    }
  }
  if (!browser) throw Error("WebView2 connection failed");
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(20000);
  await page.locator(".brand").waitFor();
  await page.evaluate(projects => {
    localStorage.setItem("branchdesk.workspace", JSON.stringify({
      groups: [{ id: "local", label: "Local repositories", projects }],
      activeGroup: "local", activePath: projects[0].path,
    }));
    localStorage.setItem("branchdesk.settings", JSON.stringify({ projectNavigation: "tabs", refreshSeconds: 0 }));
  }, projects);
  await page.reload();
  await expect(page.locator(".diff-scroll")).toContainText("switch-sample:Primary:initial", { timeout: 20000 });
  await page.bringToFront();

  const samples = [];
  for (let index = 0; index < warmupSwitches + measuredSwitches; index++) {
    const project = projects[(index + 1) % projects.length];
    const marker = `switch-sample:${project.name}:${index + 1}`;
    writeFileSync(join(project.path, file), marker + "\n");
    const sample = await observeSwitch(page, project, marker);
    if (index >= warmupSwitches) {
      samples.push({ switch: samples.length + 1, checkout: project.name, branch: project.branch, ...sample });
    }
  }
  const summaryKinds = { lastSeen: 0, confirmed: 0 };
  for (const sample of samples) summaryKinds[sample.summaryKind]++;
  const timings = Object.fromEntries(["summaryMs", "confirmedMs", "updatedDiffMs"]
    .map(metric => [metric, stats(samples.map(sample => sample[metric]))]));
  const result = {
    recordedAt: new Date().toISOString(),
    benchmarkCheckout: git(process.cwd(), "rev-parse", "HEAD"),
    releaseRevision: process.env.BRANCHDESK_RELEASE_REVISION || null,
    executableSha256,
    machine: {
      windows: release(), webview: await browser.version(),
      git: git(root, "--version"), node: process.version, cpu: cpus()[0]?.model,
      logicalCpus: cpus().length, ramBytes: totalmem(),
    },
    scenario: { linkedWorktrees: projects.length, changedFilesPerCheckout: 1, warmupSwitches, measuredSwitches },
    definitions: {
      start: "Trusted project-tab click observed in capture phase inside WebView2",
      summaryMs: "First render frame with the expected Last seen label, or confirmed summary if no cached frame was observed",
      confirmedMs: "First frame with matching active tab, repository, branch and change count confirmed by Git",
      updatedDiffMs: "First frame under the confirmed checkout containing the unique change written before that click",
      p95: "Nearest rank (ceil(sample count × 0.95))",
    },
    summaryKinds, timings, samples,
  };
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ output, summaryKinds, timings }, null, 2));
} finally {
  if (child?.pid && child.exitCode === null) { child.kill(); await sleep(1500); }
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
  // root is exclusively the directory returned by mkdtemp above.
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
