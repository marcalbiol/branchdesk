---
name: validate-app
description: Validate Branchdesk application changes with Playwright or native end-to-end tests, visual inspection and recorded evidence before completion.
---

# Validate Branchdesk

1. Inspect the diff and identify affected user flows. Use example data, mocked IPC or disposable Git repositories.
2. Run `pnpm validate:app` from the repository root. This runs the renderer E2E suite and captures example workspace screenshots in `.branchdesk/validation/screenshots`.
3. Inspect the screenshots and the affected flows. For visual changes, capture and inspect additional screenshots of the changed state, relevant themes and window sizes. Add or update regression tests where behavior changed.
4. For native WebView or IPC behavior, run the relevant Tauri desktop checks and `pnpm test:native` as appropriate. Browser results do not establish native correctness.
5. After inspecting the result, run `pnpm validate:review -- "describe the flows, themes and sizes inspected"` to record review for the current files. Never record a review you did not perform.
6. Report test results, evidence paths, native checks and any blockers. If tests fail or the environment blocks validation, leave it unverified and explain why.

The `ui-validator` agent can perform this review when the parent explicitly delegates it. The parent remains responsible for fixes and completion.