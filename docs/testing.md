# Testing strategy

Media review tests cover supported formats, damaged input, path restrictions and working-tree versus Git revision previews in a disposable repository. Images and PDFs are limited to 8 MiB.

Run configuration coverage includes `tests/run-profiles.test.js`, the mocked IPC flow in `tests/e2e/run-profiles.spec.js`, and the Rust `run_profiles` tests using disposable Git worktrees. Native tests exercise working directories and process termination. System credential-store availability requires platform validation.

On Windows, build with `pnpm exec tauri build --debug --no-bundle` and run
`node tests/desktop/windows-run-profiles.mjs` to exercise the WebView, npm launcher, process
termination and a temporary system credential. The test removes its credential and temporary worktrees.

Package script positions and invalid JSON are covered by `tests/package-scripts.test.js`.
`tests/e2e/package-scripts.spec.js` covers the toolbar, gutter and explicit start/stop with mocked IPC.
The Windows WebView test also runs temporary package scripts through the toolbar and gutter, checks the integrated terminal output, and sends input to an interactive script.
The Node session tests cover worktree isolation, stop/exit ordering, restart metadata and retention of bounded completed sessions.
The package run history tests check recent script identity, worktree isolation, pinning and retention. Native tests check package argument separation and sensitive environment validation.
The Run Anything catalog tests cover homonymous scripts, package and profile matching and the package registration limit.
The native file history test uses real Git in a disposable repository to check a rename, deletion, literal paths and the comparison of a deleted revision.
The Find in Files native test covers literal text, Unicode line and column coordinates, invalid regex, cancellation, and exclusion of ignored, sensitive, heavy and binary paths.
The recent locations tests cover persistence of references and positions, worktree isolation, retention limits, and back and forward history.
Bookmark tests verify identity across worktrees, branches, lines and commits, plus rename, removal and retention.
Local comparison tests check exact selection and empty clipboard input, along with binary, byte and line limits. The file reader uses the existing native project preview tests for path and sensitive-file policy.
Changelist tests cover worktree isolation, rename reconciliation and cleaned changes. A disposable Git fixture compares the real index tree and working tree status before and after creating, assigning, renaming and removing a group.

Branch context actions are covered by `tests/e2e/branch-context.spec.js` for pointer and keyboard access, targeted dialogs and error handling. `tests/e2e/workspace.spec.js` covers creating a branch from the current branch both with and without checkout. Rust branch-context tests use disposable repositories and a local bare remote to verify ref validation, tracking, push/fetch/pull, deletion, integration and recovery references.

`tests/e2e/branch-browser.spec.js` covers compact navigation, reference search, tree expansion, local and remote branch and tag history without checkout, and the checked-out branch accent in both themes. Native tests verify remote reference listing and validated history requests for tags and remote branches.

`tests/e2e/project-files.spec.js` checks file-type icons alongside lazy tree loading, preview, drafts and safety prompts. Native tests cover bounded listings and safe file previews.

`tests/reference-tree.test.js` checks nested directory grouping and preservation of full ref names. The branch browser E2E suite checks folder collapse, search, flat mode and preference persistence.

`tests/recent-branches.test.js` checks checkout ordering, pruning and limits. The branch browser E2E suite verifies that browsing history does not change recent branches and that the group can be hidden.

The partial staging dialog windows large patches. `tests/patch-window.test.js` checks row offsets and focus order, and `tests/e2e/partial-large.spec.js` checks bounded DOM size, keyboard navigation and hunk selection with mocked IPC.

`tests/diff-fold.test.js` checks context folding and line preservation. `tests/e2e/diff-fold.spec.js` exercises folding and expansion in split and inline views.

History pagination is checked against Git in the Rust suite. `tests/e2e/history-pages.spec.js` checks loading another page and bounded graph rows with mocked IPC. The switch suite covers late history responses after project changes.

Commit comparison and first-parent history have native tests using disposable repositories. The Playwright suites `compare-commits`, `first-parent`, `saved-history-filters` and `named-layouts` cover their workspace controls. Node tests cover saved filter and layout operations.

`tests/e2e/branch-inspector.spec.js` checks the three-pane history layout, filtering by reference, searching loaded commits, opening a file diff on demand without scrolling the history, and right-click commit actions with explicit confirmation. `tests/e2e/history-pages.spec.js` also checks author and date filters on loaded commits.

`tests/pull-requests.test.js` checks GitHub and Bitbucket remote recognition and provider payload normalization. `tests/e2e/pull-requests.spec.js` checks public request discovery, search and merged-state filtering with mocked provider responses. Private-repository authentication and review mutations are not implemented yet.

Operation log coverage includes credential redaction, bounded session storage, repeated errors, and a mocked clone failure with copy and clear actions. Run `pnpm test` and `pnpm test:e2e` for these checks.

`tests/e2e/git-console.spec.js` checks console output, repository isolation, copy, clear and history filter preservation with mocked IPC. Native console tests exercise successful and failed Git commands, background-read suppression, credential redaction and output limits using disposable repositories.

On Windows, `node tests/desktop/git-console.mjs` verifies staging, a failed push and clearing the console in a built Tauri application. Build it first with `pnpm exec tauri build --debug --no-bundle`.

Native clone coverage uses a disposable local repository to check missing parent directories and protection of existing destinations. Windows tests also check conversion of extended drive and UNC paths for Git. Run `pnpm test:native`.

## Layers

1. **Node tests** — pure diff and conflict parsing, graph layout, remote grouping, context persistence, Vite watcher behavior and Windows launcher readiness without pnpm on PATH. Run `pnpm test`.
2. **Rust integration tests** — invoke the same Git adapter used by Tauri against disposable repositories and local bare remotes. Assert the working tree, index, refs and errors. Run `pnpm test:native`.
3. **Playwright renderer E2E** — exercise the actual React UI and Monaco in Chromium. Example data covers visual workflows; mocked Tauri IPC covers workspace switching. Run `pnpm exec playwright install chromium` then `pnpm test:e2e`.
4. **Native desktop E2E (planned)** — build a test-only Tauri app and drive its real webview with WebdriverIO/Tauri WebDriver. Use temporary Git repositories and a local bare remote. This verifies IPC, native dialogs, filesystem permissions and OS behavior. Keep the driver out of release builds. Direct tauri-driver supports Windows and Linux; evaluate the Tauri service for macOS. See [Tauri testing documentation](https://v2.tauri.app/develop/tests/webdriver/).
5. **Release smoke tests (planned)** — install and launch signed artifacts on clean Windows, macOS and Linux machines, verify upgrade/uninstall and check OS prompts.

## Coverage matrix

| Area | Automated today | Additional cases to add |
| --- | --- | --- |
| Watcher | Native directory ignored on Windows/POSIX, real frontend change observed | Long paths, rapid rebuilds, locked files, junctions |
| Diff | Changed lines, empty input, diff3 markers, split/inline UI | CRLF, missing final newline, very large files, binary and encoding detection |
| Changes | Untracked, staged + unstaged, initial commit, unstage, rename, delete, Unicode | Submodules, ignored files, rename with edits, external index changes |
| Commit | Valid/empty message, conflict prevents commit in UI | Hooks failing, signing failures, amend, identity missing |
| Git log and branches | One sidebar entry, branch and tag filters that preserve other search fields, creation and rebase entry points, context menu keyboard and pointer access, switching and comparing branches | Additional concurrent worktree changes and platform clipboard behavior |
| Workspace navigation | Header selector with recent projects and workspace groups, per-worktree drafts and selection, no reference sidebar in Files or Local changes, folding panels without losing the open content, and Git console below the log | Visual review in both themes and Windows checks with linked worktrees |
| Merge | Real conflict, base/ours/theirs, stale edit rejection, stage resolution, pencil UI | Multiple hunks, add/add, modify/delete, binary, rename conflicts, abort/rebase |
| Remotes | Local bare push/fetch/pull, missing remote, remote add and URL validation | Divergence, rejected push, authentication failure, network interruption, clone cancellation |
| Workspaces | HTTPS/SSH grouping, multiple projects/remotes, draft restoration, mocked IPC switching | Deleted/moved clones, duplicate names, concurrent switching, restart in native app |
| Settings | Theme, density, diff default, refresh selection, persistence and reset | Native restart, high contrast, keyboard-only navigation, scaling |
| History | Real log, graph parent layout, history navigation | Large histories, octopus merges, tag navigation, pagination |
| Revisions and staging | Root commit inspection, branch comparison, selected lines, stale patch rejection, renderer navigation | Large files, additional encodings and rename edge cases |
| Stashes and history actions | Stash apply/pop, stale references, cherry-pick conflict abort, published-head guard, confirmation UI | Hook failures, interrupted revert and continuation on each platform |
| Repository tools | Worktree lock and dirty removal refusal, tag creation/deletion, reflog recovery, blame and path validation, mocked UI | Concurrent changes, unavailable worktrees and large blame output |
| Distribution | CI frontend build and Rust tests | Native installer smoke tests, signatures, update path |

## Native E2E plan

Create a fixture factory under the OS temporary directory. Each test receives a new repository, explicit Git identity, disabled hooks and an optional bare remote. Use local paths for network-independent Git tests. Exercise one real Tauri window through the driver, and assert both visible state and Git state after each action. Clean up only the fixture directory owned by the test.

Start with these journeys

1. Open a repository, stage a file, commit and inspect the resulting commit.
2. Create two branches with conflicting edits, merge, open the pencil, resolve a block and commit. Repeat with an external edit to ensure stale results are rejected.
3. Clone or connect a local fixture, add a remote and push/fetch/pull against the bare remote. Simulate rejection and verify the error remains visible.
4. Open projects from two remote namespaces, switch tabs and projects, restore drafts and restart the app.
5. Change settings, restart and verify persistence. Test keyboard navigation and scaled displays.

Run fast Node and renderer suites on each pull request. Run Rust tests on Linux and Windows, then native WebDriver smoke tests on supported runners. Retain failure traces without credentials. Run full platform installer checks before release.

## Limits

The existing Playwright suite runs in a browser and does not prove native IPC or installer behavior. Tests cover known cases and cannot establish exhaustive correctness. Unsupported conflict types and unimplemented features remain explicit gaps.

The toolbar renderer tests cover sidebar navigation, conflict-aware actions,
bulk staging, stash creation, comparison and the narrow-window menu. The
scrollbar renderer test checks theme colors and scrolling in the change list
and diff. Native tests verify that staging and unstaging all files preserves
working-tree contents in disposable repositories.

Set BRANCHDESK_TEST_PORT to use a separate Playwright server port when another development server is running.

## Rebase, conflicts and terminal

Rust integration tests exercise linear rebase plans, recovery references, rejection of stale or dirty plans, conflict abort, binary selection, modify/delete and rename/delete resolution. The Windows Tauri E2E flow verifies real terminal input, resizing, multiple sessions, hiding, reopening from the status bar and close confirmation.

The next E2E milestone uses pinned public GitHub repositories and disposable local clones and bare remotes. Keep network-dependent tests separate from offline tests. Do not push to public repositories. Replace simulated renderer IPC in real-workflow tests as described in the [daily TODO](todo-2026-12-30.md).

## Desktop smoke

Run from the root with Node 24, Git, pnpm 11.25 and a frozen install.

- `node tests/desktop/git.mjs` is offline. It tests the fixture and Git CLI independently of Branchdesk.
- `node tests/desktop/git.mjs --online` fetches Branchdesk at 149f2dc41f669b4e2ea6bee6241514b11a7497dc over HTTPS. This step requires GitHub and fails on network errors. The full ancestry allows a new bare remote to accept the fixture. The source is never configured as a push target. Both paths use fresh directories, local identity, disabled hooks and file-only transport for all pushes.
- `pnpm test:native` runs the Rust adapter tests. Browser tests still use demo data or simulated IPC, including the 50k scroll test.
- `node tests/desktop/smoke.mjs` targets the real desktop renderer via the WebDriver HTTP API. The only setup in web storage is the temporary repository for session restore. It checks the visible changed file, stages through the toolbar, verifies the index, commits through the form and verifies HEAD and clean status. The file picker and physical keyboard are separate manual checks.

### Windows checklist

Start with the [v4 Windows guide](windows-p0.md) for clean worktree setup, safe return, test data and manual checks. The summary below assumes that isolated checkout.

Use a disposable Windows account or VM with an empty profile, Git, Rust MSVC,
Visual Studio C++ build tools, WebView2, Node and pnpm. Put matching
msedgedriver.exe on PATH. Close other test sessions. Use the default Cargo
target location. In PowerShell from the repository root run each command
only after the previous one succeeds.

```powershell
pnpm install --frozen-lockfile
pnpm test
node tests/desktop/git.mjs
pnpm test:native
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
cargo install tauri-driver --locked
pnpm exec tauri build --no-bundle --config tests/desktop/tauri.test.json
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$env:GIT_ALLOW_PROTOCOL = 'file'
tauri-driver --native-driver (Get-Command msedgedriver.exe).Source
```

In a second PowerShell at the same root run `node tests/desktop/smoke.mjs`.
Stop the driver with Ctrl+C and discard the test profile after the run.
For Linux use WebKitGTK 4.1 development files, WebKitWebDriver on PATH, a
graphical session and an isolated user. Use the same build command and run
`GIT_ALLOW_PROTOCOL=file tauri-driver` then the same Node command. Both driver
paths await validation. Do not run against a personal profile.

- [ ] Verify actual folder picker, index and commit with Git, then restart.
- [ ] In a disposable clone reject stale conflict edits, abort merge and rebase, check HEAD and worktree. Exercise rejected push only against a local bare remote.
- [ ] Confirm PTY Unicode, resizing and close. Check 100% and 150% scaling, compact mode, horizontal scroll and staging just one distant edit. Check binary handling.
- [ ] Switch A → B → A with delayed reads. Check drafts, selected worktree, content and index after external edits.

### Diff benchmark

Run `node scripts/diff-bench.mjs`. One warm-up and ten samples per size measure
diffRows only. The bounded Myers search handles up to 256 insertion/deletion
steps subject to a comparison budget. Over-budget regions are marked as incomplete.
The preview reports unverified line counts and hides uncertain rows. Demo
patch construction rejects such results. Desktop selection uses Git's own
hunks and validates the expected patch before applying selected lines. The full line model stays in memory.
Rendering assumes 21 px rows. Browser find only sees mounted text. The Windows
release check below covers folding and interaction with large partial patches.
General native latency measurement remains part of PERF-00.

### Windows release · large diff and partial staging

With WebView2 and the Tauri prerequisites installed, run from the project root.

```powershell
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config tests/desktop/tauri.perf.json
node tests/desktop/large-diff.mjs
```

The test starts the release app with an isolated WebView profile and a temporary
Git repository. It uses a local debugging endpoint and a test-only zoom
permission. It checks 50k sparse and 1k dense lines, real zoom, folding,
keyboard selection, stale patch rejection, the index and the worktree.
It samples JS heap after forced GC and sums process-tree working sets and
private bytes for at least 60 seconds. Results and screenshots are written to
`.branchdesk/validation/MAR-16/`. The working-set sum can include shared pages
more than once. This test does not measure OS display scaling or prove the
absence of long-term leaks.

### Repeatable regression checks

- `node --test tests/large-diff.test.js` checks sparse, repeated, dense and pure insertion cases. The dense case exceeds the edit budget while retaining matching interior lines.
- `pnpm exec playwright test large.spec.js switch.spec.js --repeat-each=2` uses simulated IPC. Verify marked partial previews and no highlighted guesses. The switch tests explicitly hold responses and release them after newer actions. They cover late open, status, history, initial and refreshed content, draft restoration and a refresh superseding opening history.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml partial_staging_uses_real_hunks` checks the real adapter against 50k sparse and 1k dense files. Only edit 10 may enter the index. The worktree must keep every edit and replaying the selection must fail.
- On Windows, repeat those two files through Select lines and inspect `git diff --cached` and `git diff`. Use two worktrees with the same relative filename and different contents. Check the final project, draft, diff and log after A → B → A and after a failed open. Confirm no obsolete patch dialog appears.

### P0 v3 status and worktree checks

Run the manual benchmark outside other suites. It is ignored by default.

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml benchmark_status -- --ignored --nocapture
cargo test --locked --manifest-path src-tauri/Cargo.toml status_
pnpm exec playwright test switch.spec.js large.spec.js --repeat-each=2
```

The benchmark creates disposable repositories with three local remotes, a new
file, 10 or 3,000 tracked files and 2 or 2,000 extra branches. It measures
the Rust status entry point after warm-up. The regression test checks the
command count for ordinary fetch URLs. Detached HEAD and unusual remote
formats can require additional calls. Compare distributions on the same
host. Do not use elapsed milliseconds as a CI threshold.

On Windows use a disposable clone and a linked worktree with different
branches and a common relative filename. Record the version of Git.

1. Edit and stage a file, edit it again, then add an untracked file externally.
   Compare the UI with `git status --porcelain=v1 --untracked-files=all`.
2. Change the local upstream or detach HEAD. Compare `git branch --show-current`
   and, when configured, `git rev-list --left-right --count HEAD...@{upstream}`
   (quote the last argument in PowerShell). Set a separate push URL on a
   temporary remote. Compare fetch metadata with `git remote get-url origin`.
3. Switch A → B → A. The pending summary is advisory. Verify independent
   drafts and content. Rename a disposable checkout while it is closed,
   reopen it and confirm the failure does not replace the current project.
4. Refresh while staging, then compare the visible index to `git diff --cached`.
   Repeat with a slow repository. The automated renderer test controls IPC
   order explicitly. The desktop timing still needs verification.

### Preview size limits

Run `pnpm test:native` and `pnpm exec playwright test preview-limits.spec.js` to verify that large and binary files show a clear preview message. Native tests also check the index, revisions and partial staging, and confirm whole-file staging remains available.

## Codex application validation

Run checks according to the changed behavior. The full CI workflow runs Node,
Rust, renderer E2E and the production build on pull requests and pushes to
integration branches or main. The `ci-gate` job requires all four suites.
Configure it as a required check in branch protection where available.
The workflow checks out the PR head SHA explicitly. Integration must use the
same SHA or obtain a new successful run for the resulting merge commit.

### Focused checks

```sh
pnpm validate:focus -- node tests/ci-validation.test.js
pnpm validate:focus -- playwright workspace.spec.js
pnpm validate:focus -- native
pnpm validate:focus -- build
```

Select only relevant commands during development. Node accepts test files,
Playwright accepts spec paths and options, and native accepts a Cargo test
filter. The wrapper reports a compact result on success and prints useful
failure output. Use disposable repositories for Git mutations. Git adapter
changes require real native tests. IPC, process and WebView changes also need
the applicable desktop checks on the affected platform.

For visual changes, inspect the actual affected views in relevant themes and
window sizes. `pnpm validate:app` captures the example workspace screenshots
under `.branchdesk/validation/screenshots`. Inspect them and the changed
flow, then record the actual review with
`pnpm validate:review -- "describe what you inspected"`. The review is tied
to the visual files and screenshot contents. Example screenshots alone cannot
establish correctness of an unvisited flow. The trusted Codex Stop hook checks
current evidence and reports unresolved blockers. Trust changed hooks in
`/hooks` where supported.

### Integration evidence

Commit the task, wait for the full CI run and inspect its summary first. On a
clean tree, run `pnpm validate:ci -- <run-id>`. This verifies the repository,
workflow, completed run, exact SHA and success of each required job through
the GitHub API. For private or rate-limited repositories authenticate `gh`.
The local evidence is invalidated by a different SHA or dirty tree. Focused
checks do not replace the integration gate. Prefer fast-forward integration;
a new merge commit needs its own successful CI run. Check the remote before
pushing and respect branch protections. Close the issue after the verified
main push succeeds.

The CI summary contains suite results, executed test counts when available,
duration, SHA and run link. Build has no test count. Open failure artifacts
only when a check fails. Logs are redacted for common credential formats and
artifacts expire after seven days. Use synthetic fixtures only. Playwright
runs in Chromium with example data or mocked IPC and does not establish native
desktop correctness. CI minutes and Codex tokens are separate measures.

The manual Native platform validation workflow runs real Rust tests and
desktop builds on Windows, macOS and Linux. Select the installer option for
release-risk validation. It creates no releases. Run relevant desktop smoke
checks on the affected platform when IPC, processes or WebView behavior changes.
The existing release workflow remains separate.

### Project removal and changes layout

- The workspace Playwright suite checks cancellation, removal of inactive and
  active projects, persistence, reconnection and the absence of Git mutations.
- The workspace layout test checks that Local changes fills the available
  height and that Git log remains accessible from Navigation. Inspect dark and
  light themes and narrow windows during visual review.

### Workspace navigation and Git remotes

- The workspace E2E suite checks that the top selector appears for multiple
  workspaces and that project drafts survive switching.
- The custom workspace E2E suite covers workspaces spanning Git hosts,
  overlapping memberships, favorites and restoration by checkout path.
- On Windows, build a release with `pnpm exec tauri build --no-bundle` and
  run `node tests/desktop/windows-workspaces.mjs`. Set
  `BRANCHDESK_RELEASE_EXE` if the executable is elsewhere. The test uses an
  isolated WebView2 profile, temporary Git repositories and a linked worktree.
  Hostnames are local remote configuration fixtures and the test blocks
  network Git transport. It checks three namespace groups, membership in
  multiple custom workspaces, A → B → A and independent drafts and project
  selections across a full desktop restart. Screenshots are saved under
  `.branchdesk/validation/MAR-21/`.
- The repository tools E2E suite checks remote URL redaction, editing and
  removal confirmation. The native `remote_configuration_and_url_validation`
  test exercises Git remote operations in a disposable repository.

### Project files

- The editor E2E tests cover undo, redo, find, replace, save and external-change
  errors. The native save test checks path containment and prevents overwriting
  changed files.

- The project files E2E suite checks folder expansion, keyboard navigation,
  preview, refresh, visibility and inaccessible or binary files.
- The native project files test checks path containment, hidden Git metadata
  and preview limits using a temporary directory.

### Windows P0 desktop validation

On Windows, build the test-only release configuration and run the WebView2
checks from the repository root.

```powershell
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config tests/desktop/tauri.p0.json
node tests/desktop/windows-p0.mjs
```

The script uses a disposable profile, two linked worktrees and a separate
conflict repository. It checks project switching, drafts, real staging and
commit, stale conflict rejection, merge and rebase abort, and branch comparison
without changing HEAD or the working tree. It also checks terminal startup,
interactive PowerShell input, Unicode output, resize and close confirmation.
The native Rust test
`real_pty_accepts_input_and_resize` checks PTY input and resizing.
The test-only configuration enables WebView zoom for the 100% and 150%
checks. This does not change Windows display scaling or verify physical DPI.

The script records 20 switch samples and a 60-second idle process-group
measurement in `.branchdesk/validation/MAR-14/results.json`, with screenshots
at both zoom levels. Process working sets may count shared pages more than
once. Latency includes the Playwright interaction and assertions. Run without
other workloads for comparable measurements. The test uses a loopback
WebView2 debugging endpoint and requires the Windows desktop session.

### Visual navigation and file status

The project navbar tests cover dropdown positioning and outside-click dismissal. The panel-window tests cover moving, resizing, docking, persisted geometry and project panes in the renderer.

The visual-navigation tests cover rail navigation with the sidebar collapsed, title-bar actions, and Git status on files and parent folders. The file-tree status unit test covers nested changes and unsaved drafts.

### Windows desktop baseline

The [desktop baseline](desktop-baseline.md) describes the release WebView2
benchmark for four and twenty projects, including measurement limits,
reproduction commands and initial performance budgets.

### Context switching and cancellation

Run `node tests/desktop/windows-context.mjs` after building the release on
Windows. Set `BRANCHDESK_RELEASE_EXE` if the executable is elsewhere.
The test uses linked temporary worktrees and a local bare remote with a
delayed upload-pack. It checks native cancellation, navigation during fetch,
and independent drafts and diffs. It also checks the Worktrees list with
repeated checkout names, a locked linked checkout, detached HEAD and a missing
directory. A refresh after an external branch change must update the current
row. A different repository substituted after listing must be rejected
without changing the active checkout. Opening the valid locked link must
restore its draft. The test captures the list under
`.branchdesk/validation/MAR-23/`. The Rust tests also cancel a running child
process. Renderer tests cover stale responses, pending opens and manual and
automatic fetches. Fetches finish in their original repository when switching
projects, since they can update Git references.

Run `node tests/desktop/windows-switch-latency.mjs` separately from the other
suites to measure warm switching in a Windows release. The test verifies
the branch and fresh diff for each observed switch. See the [desktop baseline](desktop-baseline.md#mar-79--resumen-caliente-y-diff-actualizado)
for the measurements and fixture details.

### Selective Git refresh

Run `node tests/desktop/windows-watch.mjs` against a Windows release. The
test changes tracked and untracked files, the index, commits and packed refs
in disposable linked worktrees. It checks updates before the five-minute
fallback interval. The renderer test covers event routing and rescan recovery.
The native test `worktree_refresh_uses_fewer_git_processes_than_full_status`
compares Git invocation counts.
On the Windows fixture, full status used six Git processes and a worktree
refresh used two.

The watcher monitors the active repository and its Git metadata. File and
index events request changes only. Ref and configuration events request a
full status. Lost events and directory changes rebuild the watcher and
rescan. A configured refresh interval of zero disables automatic refresh.
With notifications available, a full fallback scan runs at least every
60 seconds or at the configured interval when longer. If watching fails,
the configured interval remains the fallback.

### Workspace synchronization (MAR-22)

The Node tests cover bounded concurrency and independent results. Native tests
use disposable repositories and local bare remotes to verify guarded pulls.
The workspace Playwright flow covers selection, pull confirmation, retry and
footer visibility at 800×650. Review the dialog in both themes.

### Push review (MAR-81)

Native tests use local bare remotes to check normal and force pushes, stale
references and protected branches. Playwright covers commit and file review,
target changes, force confirmation and failed pushes. Review the dialog in
both themes and at narrow window sizes.
On Windows, build with `pnpm exec tauri build --debug --no-bundle`, then run
`node tests/desktop/push-review.mjs` against the built executable. The test
uses a disposable local bare remote and verifies normal and force pushes in WebView2.

# Conflict coverage

The native test `multiple_add_add_conflicts_preserve_external_edits_and_abort` uses a disposable Git repository to verify multiple add/add conflicts, stale editor rejection, staged resolution and abort recovery. On Windows, build with `pnpm exec tauri build --no-bundle` and run `node tests/desktop/windows-conflicts.mjs`. The WebView2 test also checks binary and rename/delete choices, rejects an edit from a separate process, verifies the Git index and checks that abort restores the original working tree.

Interactive rebase recovery is covered by `interrupted_interactive_rebase_can_continue_after_resolution`. On Windows, build with `pnpm exec tauri build --no-bundle` and run `node tests/desktop/windows-rebase.mjs`. The WebView2 test uses a disposable repository and starts the rebase from the workspace. It checks interruption, abort to the original HEAD, continuation through two conflicts, commit order, the recovery ref and a clean working tree.
