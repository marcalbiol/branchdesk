# Testing strategy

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
| Branches | Create, switch, missing/invalid branch, detached HEAD | Dirty-tree checkout refusal, branch deletion, worktrees |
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

The toolbar renderer test covers navigation, conflict-aware action availability
and bulk staging. Native tests verify that staging and unstaging all files
preserves working-tree contents in disposable repositories.

Set BRANCHDESK_TEST_PORT to use a separate Playwright server port when another development server is running.

## Rebase, conflicts and terminal

Rust integration tests exercise linear rebase plans, recovery references, rejection of stale or dirty plans, conflict abort, binary selection, modify/delete and rename/delete resolution. A PTY smoke test exercises real input and resizing. The terminal and rebase UI still need native Tauri E2E coverage.

The next E2E milestone uses pinned public GitHub repositories and disposable local clones and bare remotes. Keep network-dependent tests separate from offline tests. Do not push to public repositories. Replace simulated renderer IPC in real-workflow tests as described in the [daily TODO](todo-2026-12-30.md).
