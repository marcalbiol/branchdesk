---
name: validate-app
description: Validate affected Branchdesk flows with focused tests, real visual review and exact-SHA CI evidence.
---

# Validate Branchdesk

1. Inspect the diff and select affected regression tests. Use `pnpm validate:focus -- node <test-file>`, `playwright <spec>`, `native [filter]`, or `build`. The command prints a compact result and failure details.
2. Use disposable Git repositories and local remotes for mutations. Git adapter changes need real native tests. IPC, process and WebView changes also need the relevant desktop checks on the affected platform.
3. For visual changes inspect the actual changed flow in the affected themes and window sizes. `pnpm validate:app` captures the example workspace for review. Inspect those screenshots and the changed flow, then record only the review actually performed with `pnpm validate:review -- "what was inspected"`. Example screenshots alone cannot verify a changed flow.
4. Assign one owner for final validation. CI runs the complete suite for the committed SHA. Import a successful run with `pnpm validate:ci -- <run-id>` before integration. Do not repeat the full suite locally when exact-SHA CI is available.
5. The ui-validator may review affected views when explicitly delegated. Coordinate ownership and report focused checks, actual visual observations, native checks and remaining limitations. Never claim a review or native coverage that did not occur.
