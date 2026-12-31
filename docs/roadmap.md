# Branchdesk roadmap

## Product direction

Branchdesk is a lightweight, read-first Git workspace for people switching between several projects and environments. The core loop is to select a project or worktree, read files, review changes and compare history. Code editing, language analysis, indexing and debugging remain in external tools. Git conflict resolution stays available as a focused workflow.

Prioritize the following increments using the existing Linear issues before creating new ones.

1. Finish and validate read-only project browsing and diff navigation (MAR-50, MAR-11). Keep previews bounded and load directories on demand.
2. Build on named workspaces, overlapping memberships and checkout-specific restoration (MAR-21), and the worktree list with guarded opening (MAR-23). Follow up with branch and worktree creation from an explicit revision (MAR-80).
3. Measure the warm project summary and refreshed diff separately in a native release. Aim for summary p95 below 150 ms. Retain the resource and diff baselines (MAR-15, MAR-17, MAR-18, MAR-19, MAR-20) and verify stale responses cannot cross project boundaries.
4. Add hosted review queues and pull-request context when needed (MAR-10). System Git already handles local operations against configured remotes.
5. Treat execution profiles and service management as optional follow-ups (MAR-12, MAR-24, MAR-26). Never run project scripts automatically when opening a project.

MAR-22 adds explicit workspace synchronization with bounded concurrency, per-repository results and guarded fast-forward pulls.
MAR-81 adds a push review with commit and file previews, editable targets and an explicitly confirmed force-with-lease option.

The milestones below retain the earlier delivery history and acceptance criteria. The direction above governs their priority.

## Delivery loop

For each increment, define acceptance criteria, add tests, implement, run the relevant suites and build. Investigate failures, fix and rerun. Commit and push verified increments. Use disposable Git repositories for all mutations. Keep incomplete features hidden until usable.

## Ordered milestones

| Step | Scope | Acceptance and tests |
| --- | --- | --- |
| 1 | Commit details and branch comparison | Select a commit or two refs, list changed files and view diffs. Test roots, merges, missing refs, renames and UI navigation. |
| 2 | Hunk and line staging | Stage and unstage selected changes from the diff. Test adjacent hunks, added/deleted files, stale patches, CRLF and no final newline. |
| 3 | Stash manager | Create, inspect, apply, pop and drop with explicit confirmation for deletion. Test untracked files and conflicts. |
| 4 | Cherry-pick, revert, amend and undo | Preview affected commits, guard published history and dirty trees, support continuation or abort. Test conflicts and recovery. |
| 5 | Worktrees, reflog, blame and tags | Manage worktrees safely; inspect reflog and line attribution; create and inspect tags. Test locked worktrees and invalid refs. |
| 6 | Interactive rebase | Preview and validate ordered actions, squash/reword/drop, continue/abort. Test interrupted and conflicted rebases and recovery. |
| 7 | Advanced merge handling | Base view, multiple conflicts, rename/delete and binary choices, stale-file detection. Test each conflict type. |
| 8 | Submodules, LFS and Git Flow | Show status and explicit operations, detect missing tools. Test nested repositories and unavailable LFS. |
| 9 | GitHub integration | Pull requests, reviews, Actions, issues and account selection. Use explicit authentication and mocked API tests; test rate limits and permission failures. |
| 10 | File review | Read-only previews for text, images and PDFs where supported; metadata and safe external-open option for other formats. Compare revisions when supported. Test size limits, malformed files, binary data and path traversal. |
| 11 | Workspace polish | Resizable panels, contextual menus, favorites, graph filters, keyboard shortcuts, operation log and per-remote sync. Test persistence and keyboard access. |
| 12 | Integrated terminal | Open interactive PTY sessions in the active project, with tabs, shell selection and safe session cleanup. Test I/O, resize, lifecycle and UI on supported platforms. |

Auto-fetch is available in Settings for the active repository, with an opt-in interval in minutes. Native desktop E2E and installer validation remain separate release gates described in `docs/testing.md`.

The integrated terminal is available on demand. See [the daily TODO](todo-2026-12-30.md) for historical implementation and validation steps.

## Multi-provider project workspace

The longer-term goal is a single workspace for repositories hosted on GitHub, Bitbucket and Gitea. Project-specific execution environments are optional and follow the core review workflow.

See the [WebStorm workflow audit](webstorm-workflow-audit.md) for screenshot-based observations, current documentation references, implemented increments and items to verify in a live session.

- Add provider adapters for repository discovery, pull requests and reviews. Support self-hosted endpoints and explicit account selection.
- Add per-project run configurations for build, test, install and start commands, working directories and environment selection.
- Store secrets in the operating system credential store. Keep secrets out of logs and shared project configuration.
- Show process status and output, support stopping processes, and require explicit execution of project commands.
- Cover provider permission failures and process lifecycle with integration tests, followed by real-repository E2E coverage.

## Product and performance follow-up · 2026-12-30

See [competitive/product analysis and performance audit](product-analysis-2026-12-30.md) for user-reported pain points, code-level findings, benchmark evidence and proposed performance budgets. The current native E2E milestone remains first. The prioritized P0–P3 task backlog is appended to the [daily TODO](todo-2026-12-30.md): performance and state correctness, custom workspaces/worktrees, project execution profiles, multi-provider adapters, then optional CLI/agent workflows. Branchdesk remains a lightweight Git and project execution workspace, not a general code editor or language-indexing IDE.
