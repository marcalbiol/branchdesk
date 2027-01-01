# Branchdesk

See [repository extensions](docs/repository-extensions.md) for submodules, Git LFS and Git Flow.

See [hosting connections](docs/hosting.md) for authenticated GitHub, Bitbucket and Gitea access.

When checking out Branchdesk's own source in development, start it with `pnpm desktop:self`. This disables the Tauri file watcher for that session so checkout cannot restart the app mid-operation. Normal development continues to use `pnpm desktop`.

The experimental [workspace and agent CLI](docs/agent-cli.md) supports explicit interactive launches and Git review.

A lightweight desktop Git workspace for reading projects and reviewing changes across repositories. Built with Tauri 2, Rust and React.

## Product intent

Branchdesk brings the version-control and project navigation parts of an IDE into one desktop window. The primary workflow is to switch between projects and worktrees, read files, inspect local and historical diffs, and review branches. Code editing, language analysis, indexing, completion and debugging are outside the product scope. Use an external editor when code needs changing.

Git actions remain available when needed, with explicit confirmation for destructive operations. The conflict editor is a focused exception for resolving Git conflicts. The integrated terminal is optional and opens on demand.

The header project selector lists recently opened projects first, followed by workspace groups. Enable the project tabs in Settings if you use the tab strip. Use **Manage workspaces** to group connected projects by work, client or any other name alongside the automatic remote namespace groups. Each workspace remembers its selected project, and each checkout retains its own view and commit draft. Local Git works with any supported remote through system Git and its configured credentials. See the [roadmap](docs/roadmap.md) for priorities.

## Review workflow

1. Use the project selector in the header to open a local repository or clone one with system Git. The selector lists recent projects first, followed by workspace groups. Enable optional tabs under **Settings → Project navigation**.
2. Open **Project files** or **Local changes** to work with a file or diff. Fold the tree or changes panel to make more room while keeping the selection and any draft.
3. Open **Git log** to browse commits and manage branches. Select a reference on the left to filter the log and use its context menu to compare or manage it. **Create branch**, **Interactive rebase** and the lower **Console** are in the same view. Open a commit file diff with **Show Diff**, Ctrl+D or a double-click.
4. Open **Repository tools → Worktrees** to see each checkout's full path, branch and availability. Open an existing checkout from that list to add it to the workspace. Branchdesk checks whether the checkout still belongs to the repository before switching.

File previews and text diffs have size and binary limits. Hosted review queues and pull-request comments are not yet integrated.

## Priorities for a lighter workspace

- Fast switching with recent projects and clear repository, branch and worktree identity.
- Read-only file browsing and reliable diff navigation, with on-demand loading and bounded previews.
- Worktree-aware state restoration and measurements of switching latency, idle CPU and memory across multiple repositories.
- Optional provider review and execution profiles after the core reading workflow is reliable. Avoid automatic script execution or background code indexing.

Branchdesk is an independent open-source project inspired by the workflow of IDE version-control panels. It is not affiliated with JetBrains.

## Features

- Automatic workspaces grouped by hosting namespace and custom workspaces with a name, color and favorite toggle. A checkout can belong to several workspaces. Projects appear in a configurable dropdown or tab bar.
- **Manage workspaces** shows the last observed branch, upstream, changes, operations and time checked for each project. Project data is read when a project is opened or refreshed.
- **Push** opens a review of outgoing commits and files. Select a commit or file to inspect its diff, change the destination, and use the split button for Push or Force Push. Force Push uses a lease and is unavailable for main and master.
- Select projects in **Manage workspaces** to fetch or pull them together. Pull requires confirmation and only fast-forwards clean checkouts. Results and retries are shown per project.
- Drag a workspace panel's title bar to float and move it. Use its dock button to return it, or drag the lower-right corner to resize it. Docked panels expose splitters where applicable. Panel positions and sizes are saved locally.
- A vertical navigation rail shows change and draft counts. The title bar shows the current project, branch and change status. File-type icons identify common source, config, script, markup and image files. File tree colors and badges indicate Git changes and unsaved drafts.
- Browse and edit project files from the folder icon. The editor supports syntax highlighting, save, undo, redo, find and replace. Saving checks for external changes.
- Review PNG, JPEG, GIF, WebP and PDF files up to 8 MiB in Project Files and compare their revisions side by side in File history.
- Per-project context for the selected file, view, draft commit message and panel state.
- Project switching first loads the checkout and local branches. Local changes, Git history, remote references and tags load when their views are opened. Longer requests appear in the status bar.
- Clone a remote repository or open an existing local repository. Manage Git remotes in **Repository tools → Remotes**.
- Review staged and unstaged changes in split or inline views. Stage and unstage selected lines or hunks in supported text files.
- Fold unchanged context in either diff view and expand individual regions as needed.
- Text previews and partial staging support UTF-8 files up to 2 MiB per side. Larger and binary files can still be staged as whole files.
- Inspect commits with text/hash, author and date filters, and compare branches. Right-click a history row to copy its revision number, cherry-pick or revert it. Create, inspect, apply, pop and drop stashes.
- Browse public GitHub and Bitbucket Cloud pull requests by state, title, author or branch. Authenticated access to private repositories and review actions are still in progress.
- Browse older commits in the Git log with **Load more commits**. The graph renders rows near the viewport.
- Select two commits with Shift or Ctrl to compare their files. Use **First parent** to simplify merge history, and save frequently used history filters per repository.
- Save named workspace layouts and restore, rename or delete them from the workspace arrangement menu.
- Open **Git log → Console** to inspect explicit Git commands, their output and failures for the active repository. Copy or clear the session output from the console. Clone output is also available under **Operation logs → Git console**.
- Cherry-pick, revert, amend and undo with confirmation and recovery controls. Amend and undo protect commits reachable from remote-tracking refs.
- Manage worktrees and local tags, inspect the reflog and line attribution, and recover a reflog commit as a new branch.
- Stage and unstage files, commit, fetch, fast-forward pull and push.
- Create branches from a compact dialog and choose whether to check them out immediately. Switch and merge branches, then browse recent commits with a branch graph.
- Browse local branches, remote branches and tags in the sidebar tree. Filter or search references, fold groups and select a reference to inspect its history without checking it out. Main and master appear first with a home icon. The checked-out branch has a Current badge.
- Group branches by directory to fold shared prefixes. Toggle Group by directory for a flat list. Branchdesk remembers the preference.
- Show or hide Recent branches to revisit recently checked-out local branches. The list is kept per repository and removes deleted branches.
- Workspace navigation uses compact icons. Open Navigation labels to show their names.
- Right-click a local branch or use Shift+F10 for history, comparison, checkout, creation, rename, tags, worktrees, integration and remote actions. Remote branches and tags offer history and copy actions. Destructive operations ask for confirmation. Rewrites and forced deletion save a recovery reference under `refs/branchdesk/branch-backups/`.
- Open the pencil on a conflicted file to compare both versions, select conflict blocks or edit the result before staging it.
- Configure theme, density, default diff view, refresh interval and session restoration.
- File and index changes refresh the working tree on demand. Reference and
  configuration changes refresh repository metadata. Periodic full scans
  recover missed notifications.
- Enable automatic fetch for the active repository and choose an interval from 1 to 1440 minutes in Settings.
- Search actions with Ctrl+K or Cmd+K.
- Interactive rebase for linear histories, with plan preview, published-history warning and recovery references.
- Resolve text, binary and modify/delete conflicts. Inspect the merge base and navigate conflicted files.
- Open an integrated terminal in the active repository, with multiple sessions per project, shell selection and Ctrl+backtick. Hiding the panel keeps sessions running, and the status bar can reopen it. Commands run with the current user's permissions.

This is an early development release. Run configurations are available from the workspace navigation. Create a build, test, install or start profile with an executable, separate arguments, a worktree-relative directory and optional environment variables. Secret values use the system credential store. Linux requires a working Secret Service session. When a package.json is detected, select a script in the top bar or use the green play icon beside its key in the file preview. Running scripts open in the lower integrated terminal, where they accept input and retain bounded output after completion. Running scripts show a red stop icon.

The Processes section lists custom runs and package scripts, with an All worktrees filter and controls to stop, restart and open output. Hiding the terminal or switching projects leaves running processes active. Closing Branchdesk stops the sessions it owns. Text conflict resolution supports standard Git conflict markers. Review the result before applying it.

The script toolbar remembers recent and pinned scripts per worktree. Its history menu can rename and configure a saved script, including its package manager, arguments and non-sensitive environment.
Open Run Anything from Search actions to find saved profiles and scripts in the active worktree. The catalog includes the root package and nested package files previously opened in the file preview.

Open File history from a file in Project Files or a working tree diff. Browse the current branch's file revisions and compare them with the working tree, a parent, or another loaded revision. Git follows renames where it can identify them. File history is limited to 800 commits.

Use Ctrl+Shift+F to search saved text in the active worktree. Enter literal text or enable Regex, optionally filter by path or extension, and open a match at its line. Searches skip ignored, sensitive, hidden heavy, binary and oversized files, with up to 200 matches.

Use Ctrl+E to reopen a recently visited file, diff or historical revision. The status bar provides backward and forward navigation. Recent locations store file and revision references plus view coordinates per worktree.

Use the bookmark button in a file preview, diff or file history to pin its current location. Open Bookmarks from the status bar or Search actions to revisit, name or remove the saved reference for that worktree.

Open Compare local text to compare two saved files, or use the clipboard button beside the file editor to compare a selection or file with clipboard text. The comparison is read-only and supports Split, Inline and swapping sides. Clipboard text is cleared when the dialog closes.

Use Changelists in Local changes to group whole files by task. Assign the selected file from its diff header and filter the Staged or Unstaged view by group. Groups belong to a worktree and follow renames reported by Git. Removing a group returns its files to Unassigned.

## Requirements

- Git available on PATH
- Node.js 24 and pnpm 11.25
- Stable Rust and the platform build toolchain
- The system dependencies in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)

Windows requires Microsoft C++ Build Tools, a Windows SDK and WebView2. macOS requires Xcode Command Line Tools. Linux requires WebKitGTK and the other Tauri dependencies.

## Development

```sh
pnpm install --frozen-lockfile
pnpm desktop
```

On Windows, after installing dependencies, double-click `launch-branchdesk.cmd`
to start the desktop development app. The launcher locates Node.js and uses the
project's installed Tauri and Vite tools. If dependencies are missing, run
`pnpm install --frozen-lockfile` first. Rust and the Tauri prerequisites are
still required for development.

For a browser-only preview, run `pnpm dev` and open http://127.0.0.1:1420/. The preview uses example data. Real repository operations require the desktop application.

Use **Connect repository** to clone a remote or open a local directory. Git uses the credentials and SSH configuration already installed on the machine. Branchdesk does not store GitHub tokens. Select connected projects by checkout path when editing a custom workspace. The active workspace is identified in the sidebar.

If cloning or another Git operation fails, open **Operation logs** in the sidebar to select or copy the error text. Clone errors also appear in the connection dialog. Logs are kept in memory for the current session and can be cleared; common credential formats are redacted.

If Windows reports error 4551, Smart App Control or another application-control policy may be blocking locally generated Rust build scripts. Consult your administrator about an approved development workflow. Hosted CI can build release artifacts. See [Microsoft's guidance](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/test-your-app-with-smart-app-control).

## Validation

```sh
pnpm test
pnpm test:native
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

The Node suite covers diff parsing, graph layout, workspace grouping and file watching. Rust tests use disposable Git repositories and local bare remotes. Playwright exercises the renderer and mocked Tauri calls. Native WebDriver coverage is planned separately.

Codex validation uses the project-local `validate-app` skill and a trusted
lifecycle hook. Run affected checks with `pnpm validate:focus`. Review visual
changes locally with `pnpm validate:app` and `pnpm validate:review`.
Import the successful exact-commit CI run with `pnpm validate:ci -- <run-id>`
before integration.
See [the testing strategy](docs/testing.md#codex-application-validation) for setup and limitations.

See [the test strategy](docs/testing.md) for the coverage matrix and remaining scenarios.

## Build installers

```sh
pnpm package
```

Installers are written under `src-tauri/target/release/bundle/`. Builds target the current platform. The release workflow builds Windows, macOS and Linux artifacts when a `v*` tag is pushed and creates a draft GitHub release. Signing and notarization require distributor credentials and are not configured.

## Project layout

- `src/` — React workspace, settings, diffs and merge editor
- `src-tauri/` — Tauri configuration and Rust Git adapter
- `tests/` — frontend, watcher and browser tests
- `docs/testing.md` — test coverage and native E2E plan
- `.github/workflows/` — CI and release automation

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Use disposable repositories for tests and never include credentials or private repository contents in reports.

## License

[MIT](LICENSE) for the project source. Dependencies retain their own licenses.

### Git action toolbar

The top toolbar provides commit preparation, bulk staging, stash creation, new
branches and remote synchronization. **More** contains branch comparison,
interactive rebase, conflict resolution and refresh. On narrow windows, actions
also move into **More**. History, branches and stash browsing remain available from the navigation rail.
The changes view suggests the next step based on conflicts and staged files.
Remote actions run only when explicitly selected (unless automatic fetch is enabled).
Scrollbars use the active light or dark theme and respect forced system colors.

### Large diffs and desktop validation

Large text diffs with sparse edits retain matching runs. Split and inline views
render a scrolling window above 500 display rows. Run `node scripts/diff-bench.mjs`
for row counts and calculation times. See [testing](docs/testing.md#desktop-smoke)
for isolated Git fixtures, limits and the Windows WebDriver smoke test.

During a repository switch the title bar can show the last known branch and
change count for the requested worktree. The previous project stays active
until Git confirms the new checkout. These summaries are memory-only and
limited to eight paths. See [status benchmarks](docs/testing.md#p0-v3-status-and-worktree-checks).

Local changes uses the available workspace height for the file list and diff.
Open Git log from Navigation to review recent commits. Use the remove button
beside a project to disconnect it from Branchdesk. Its local directory and Git
history remain intact. Open the directory again to reconnect it.

Git log opens directly on the commit list. Navigation keeps the repository and
view name visible in the breadcrumb.

Main workspace views use the breadcrumb for their title and omit introductory
descriptions. Action controls, contextual details and confirmation warnings
remain available in their respective views.
