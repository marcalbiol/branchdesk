# Large repository lists and previews

History already loads 100 commits per request and windows the graph. Changes
are shown in pages of 250, with review navigation retaining the full file
order. References initially show 200 per group and can be expanded or searched
across the entire group. The status and reference IPC responses still contain
the full lists. Server-side pagination is a possible next step if measurements
show those responses dominate.

Diffs retain the existing 2 MiB per-file preview limit and additionally stop
before constructing rows above 64,000 lines per side. Partial staging enforces
the same line limit in Rust. Dense comparisons can still report an unverified
middle section. Binary files remain unavailable for text comparison.

## Windows IPC measurements

Run `node tests/desktop/windows-ipc.mjs` after building the release. Set
`BRANCHDESK_RELEASE_EXE` when the executable is outside the default target
directory. The script creates and removes its own temporary repository and
WebView profile. It compares four individual content requests sequentially,
in pairs, and concurrently, rotating their order over 20 rounds. It checks
identical results for a rename, CRLF text, a binary file and a tracked edit.
It also measures full status on a fixture with 1,503 tracked files.

The Windows WebView2 159 run had the following timings in milliseconds.

| Operation | p50 | p95 |
| --- | ---: | ---: |
| Four sequential previews | 3,201 | 3,246 |
| Two concurrent previews at a time | 1,604 | 1,704 |
| Four concurrent previews | 922 | 1,026 |
| Full status | 1,235 | 1,253 |

These are end-to-end request timings on this machine, including Git process
startup and WebView IPC. The UI currently requests one selected preview at a
time. No production batch endpoint was added. Parallel requests reduced elapsed
time in this fixture, while increasing simultaneous Git processes.
