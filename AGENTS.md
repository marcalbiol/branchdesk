# Agent guide

## Project

Branchdesk is a Tauri 2 desktop Git client. The UI lives in `src/` and the Rust Git adapter in `src-tauri/src/main.rs`. Prefer small changes that preserve the existing React and Rust boundaries.

## Development

- Install Node.js 24, pnpm 11.25, stable Rust, Git and Tauri platform prerequisites.
- Run `pnpm install --frozen-lockfile` and `pnpm desktop` for the desktop app.
- Use `pnpm dev` for the example-only browser preview.
- Run `pnpm test`, `pnpm test:native`, `pnpm test:e2e` and `pnpm build` for validation. Install Playwright Chromium with `pnpm exec playwright install chromium` first.

## Safety and conventions

- Test Git mutations in disposable temporary repositories. Never modify a user's repository during tests.
- Pass Git arguments as separate process arguments. Validate filesystem paths and preserve work when resolving conflicts.
- Keep credentials out of logs, fixtures and persisted workspace data.
- Keep remote operations explicit and surface Git errors.
- Add regression tests for changed behavior. Browser tests use example data or mocked IPC. Native tests exercise real Git.
- For each feature in `docs/roadmap.md`, implement a small increment and add automated tests. Run the relevant tests and the build. Investigate failures, fix the cause and rerun until they pass before committing. Report any environment blocker and leave unverified work explicitly marked.
- Keep commits focused and push only when the user has authorized publishing. Test history-rewriting operations against disposable repositories, including interrupted operations and recovery.
- Keep lockfiles synchronized. Do not commit generated build outputs, local logs or credentials.
- Update README and the test strategy when capabilities change.
- Do not publish, push or create releases unless explicitly requested.
