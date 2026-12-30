---
name: validate-app
description: Validate Branchdesk application changes with Playwright or native end-to-end tests, visual inspection and recorded evidence before completion.
---

# Validate Branchdesk

1. Inspect the diff and identify the affected user flows. Run their Playwright specs first with `pnpm exec playwright test <spec-path> ...` using example data or mocked IPC. Fix failures and rerun the affected tests before starting the full suite.
2. Inspect the changed views. For visual changes, capture screenshots of the changed state in the relevant themes and window sizes. Add or update regression tests where behavior changed.
3. Use disposable Git repositories and local bare remotes for Git mutations. Run `pnpm test:native` for Git adapter changes and the relevant Tauri desktop checks for WebView or IPC behavior. Browser results do not establish native correctness.
4. Assign one owner for final validation. Run `pnpm validate:app` once for the final revision after the focused checks pass. It runs the full renderer E2E suite and captures example workspace screenshots in `.branchdesk/validation/screenshots`. Set `BRANCHDESK_TEST_WORKERS` to choose the worker count. The default is two.
5. Inspect the captured screenshots and run `pnpm validate:review -- "describe the flows, themes and sizes inspected"` to record review for the current files. Never record a review you did not perform.
6. Report focused and full test results, evidence paths, native checks and any blockers. If tests fail or the environment blocks validation, leave it unverified and explain why.

The `ui-validator` agent can perform this review when the parent explicitly delegates it. The parent remains responsible for fixes and completion.
