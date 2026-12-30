# Resource limits and concurrency

Git requests share eight execution slots. Mutations also take a lock keyed by
the canonical Git common directory, so linked worktrees serialize mutations
that can affect shared refs. Reads remain available during a fetch. Clone uses
a global slot. External Git processes remain subject to Git's own locks.

The terminal limits unacknowledged output to 256 KiB per session. The renderer
acknowledges bytes after xterm has processed them, in batches. A stalled
consumer times out after 30 seconds and the session is stopped. Closing a
session wakes its output reader. The existing event transport was retained.
Tauri Channels could reduce event overhead and provide ordered delivery, but
would still need an explicit bound for a slow consumer. The measured event
path was adequate for the fixture.

The eight-entry summary cache is persisted with schema version 1. It contains
only the repository path, display name, branch and change count. Cached values
are hints while opening and never authorize operations. Newer cache versions
are preserved. Workspace writes remain debounced by 250 ms and skip unchanged
serialized values.

## Windows validation

Run `node tests/desktop/windows-resources.mjs` with a release build, setting
`BRANCHDESK_RELEASE_EXE` if needed. The script starts a disposable PTY and
measures process-tree memory before and after the output and workspace tests.
The WebView2 run received 1,742,232 bytes in 2.10 seconds. Peak pending bytes
observed by the test consumer were 52,513. Aggregate working set was 383 MB
before and 431 MB after, with private bytes of 168 MB and 214 MB respectively.
These are snapshots, and include the WebView process tree.

The workspace write benchmark uses synthetic projects and 50 changed writes
to localStorage. For 20, 100 and 1,000 projects, serialized sizes were 1,835,
8,795 and 88,895 characters. The corresponding p95 times were 0.1, 0.1 and
0.3 ms on this machine. Timer resolution limits interpretation of the
smallest samples.

`node tests/desktop/windows-context.mjs` checks a slow local fetch, reads
during the fetch, and a queued stage in a linked worktree. It verifies the
two indexes remain separate. Rust tests cover output-window wakeups and
independent repository locks.
