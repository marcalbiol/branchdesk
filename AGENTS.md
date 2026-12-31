# Agent guide

## Project

Branchdesk is a Tauri 2 desktop Git client. The UI lives in `src/` and the Rust Git adapter in `src-tauri/src/main.rs`. Prefer small changes that preserve the existing React and Rust boundaries.

## Product intent

- Serve as one lightweight window for switching between projects and worktrees across Git hosts and environments.
- Prioritize read-only file browsing, local diffs, commit history and branch comparisons. Keep Git operations explicit and preserve work in each project.
- Keep code editing, language servers, indexing, completion and debugging outside scope. Use external editors for code changes. The focused merge-conflict editor remains available for Git recovery.
- Load file contents and repository data on demand. Avoid scanning dependency trees or running project scripts automatically. Keep optional terminals and future execution profiles separate from the core review flow.
- Evaluate navigation and performance with multiple repositories and worktrees. Make active project, branch and environment clear and prevent stale data from appearing under another project.

## Development

- Install Node.js 24, pnpm 11.25, stable Rust, Git and Tauri platform prerequisites.
- Run `pnpm install --frozen-lockfile` and `pnpm desktop` for the desktop app.
- Use `pnpm dev` for the example-only browser preview.
- Run focused checks for the affected behavior with `pnpm validate:focus`. CI runs the complete Node, Rust, E2E and build suites. Install Playwright Chromium with `pnpm exec playwright install chromium` for local browser checks.

## Safety and conventions

- Test Git mutations in disposable temporary repositories. Never modify a user's repository during tests.
- Pass Git arguments as separate process arguments. Validate filesystem paths and preserve work when resolving conflicts.
- Keep credentials out of logs, fixtures and persisted workspace data.
- Keep remote operations explicit and surface Git errors.
- Add regression tests for changed behavior. Browser tests use example data or mocked IPC. Native tests exercise real Git.
- Validate according to risk. Run affected regression tests per task. For visual changes inspect the actual affected views in relevant themes and sizes. Git adapter changes require real native tests using disposable repositories. IPC, process and WebView changes require relevant native desktop checks on affected platforms. Record limitations.
- Follow the `validate-app` skill for application changes. Capture and review visual evidence with `pnpm validate:app` and `pnpm validate:review` when visual changes warrant it. Coordinate one owner for final validation. Never record a review that did not happen.
- For each feature in `docs/roadmap.md`, implement a small increment and add automated tests. Run the relevant tests and the build. Investigate failures, fix the cause and rerun until they pass before committing. Report any environment blocker and leave unverified work explicitly marked.
- Keep commits focused. Push verified task merges to `origin/main` as described below. Test history-rewriting operations against disposable repositories, including interrupted operations and recovery.
- Keep lockfiles synchronized. Do not commit generated build outputs, local logs or credentials.
- Update README and the test strategy when capabilities change.
- Do not create releases or publish to other destinations unless explicitly requested.

## Linear project tracking

- Use [Branchdesk in Linear](https://linear.app/branchdesk/project/branchdesk-21a85ed7bc90/overview) as the source of truth for bugs, tasks and progress. Check existing issues before starting work or creating a ticket to avoid duplicates.
- Use the Mark account and the `branchdesk` workspace for this project. Verify the workspace before writing; do not use the `marcalbiol48` account or a connector bound to another workspace.
- Prefer the Linear MCP connection named `mark` when available. Select it explicitly when multiple Linear accounts are connected.
- Create issues for actionable bugs, feature work and follow-ups discovered during development. Include context, acceptance criteria, priority when useful, and reproduction steps for bugs. Link related issues and the project.
- Keep issue status and descriptions current as work starts, is blocked or finishes. Record relevant validation results and remaining work; review the backlog against the roadmap and TODOs regularly.
- If Linear is unavailable, state the blocker and keep pending work documented locally for later synchronization.

## Task branches, merges and pushes

- Treat each Linear task as a separate unit of work. Create a dedicated Git branch for it, using the issue identifier in the branch name. Keep unrelated changes and other people's work intact.
- Implement and commit only that task's changes on its branch. Run the relevant tests and build, follow `validate-app` for application changes, and record the actual validation results in Linear.
- Before integration require a successful complete CI run and build for the exact commit to integrate. Import it with `pnpm validate:ci -- <run-id>` on a clean committed tree. Prefer a fast-forward to that commit when possible. If merging produces a new commit, validate that exact merge SHA before pushing. Check the remote state and protections. Push verified `main` to `origin` without force, then confirm the main CI and close the Linear issue as Done. This authorizes pushing verified task merges to `origin/main`. Do not bypass protections.
- Leave blocked or unverified tasks open with the reason recorded. Do not merge unrelated or unverified changes. If the integration working tree has existing changes, preserve them and use a separate worktree or resolve the integration safely.
- Check the remote state before pushing. If the push is rejected or `main` contains unrelated unpublished changes, preserve the work and report the blocker. Never force-push without explicit authorization.
