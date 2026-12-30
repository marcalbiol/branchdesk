# WebStorm workflow audit

## Evidence and scope

The user supplied WebStorm screenshots covering the Git toolbar, tool-window rail, branch creation, layout arrangement, branch browsing, terminal tabs, file icons, commit search/filtering, and commit context actions. The practical review also used WebStorm 2026.3.2 for Windows in dark mode with Branchdesk on main. The active branch and working tree were left intact.

## Observed workflows

| Area | Behavior shown | Branchdesk status and follow-up |
| --- | --- | --- |
| Sync toolbar | Fetch, Pull and Push are direct actions with a terminal entry. | MAR-63 adds ahead/behind badges. The toolbar remains explicit about network operations. |
| Tool-window rail | Icons are compact, colored and reorderable. | MAR-64 adds regression coverage for persistent ordering. MAR-67 increases checked-out branch contrast. |
| Branch creation | A compact Create branch action opens a dialog with branch name and checkout choice. | MAR-65 implements the compact dialog and opt-in checkout. |
| Layout controls | A workspace arrangement menu can move panels and should remain inside the window. | MAR-66 portals and clamps the popover. More docking modes can be assessed during live inspection. |
| Branch browser | Search and Local, Remote and Tags filters make references scannable. | Existing reference tree supports these concepts. Live review should check keyboard focus, density and icon hierarchy. |
| Terminal | Multiple terminal tabs remain available. Closing the tool window hides it while a bottom bar can restore it. | MAR-68 keeps sessions mounted and adds a reopen action. |
| Project files | File types have distinct recognizable icons and colors. | MAR-69 adds typed icons for common source, config, script, markup and image files. |
| Commit log | Text/hash, branch, user, date and paths filter the graph. Presentation controls simplify the graph. | MAR-70 adds text/hash, author and date filters. Branch and path filters, graph presentation controls, and saved filter tabs remain follow-ups. |
| Commit actions | Context menu offers revision copy, cherry-pick, checkout, compare, reset/revert and branch creation based on selection. | MAR-71 adds revision copy, cherry-pick and revert with explicit confirmation. Checkout, compare, reset and branch-from-commit remain follow-ups. |
| Pull requests | Not shown in these screenshots. | MAR-73 is separate and needs provider capabilities and authentication work. |

## Public documentation checked

- The [Log tab documentation](https://www.jetbrains.com/help/webstorm/log-tab.html) describes graph presentation settings and actions available for selected commits.
- [Investigate changes in a Git repository](https://www.jetbrains.com/help/webstorm/investigate-changes.html) documents filtering commits by branch, user, date and folder, plus comparing selected commits.
- [Arrange tool windows](https://www.jetbrains.com/help/webstorm/manipulating-the-tool-windows.html) documents docking, moving, splitting and retaining a custom layout.
- The [New UI guide](https://www.jetbrains.com/help/webstorm/new-ui.html) describes tool-window icons, toolbar customization and saved layouts.

## Practical review and priorities

| Reproduction in WebStorm | Finding and follow-up |
| --- | --- |
| In Git Log, choose Paths → Select in Tree, select `docs`, then Branch → HEAD. Remove the path. | The branch remains active. Prioritize combined paginated filters and independent clearing in MAR-70. |
| With both filters active, open a new log tab using + and clear the path in the copy. | The original query remains intact. Independent saved queries are tracked in MAR-76. |
| Select two commits with Shift+Down, then choose Compare Versions and open a file. | The diff keeps the history visible. MAR-74 tracks the comparison workflow. |
| Enable Graph Options → First Parent on a HEAD-filtered tab. | The graph shows the integration sequence. MAR-75 tracks this lower-cost review aid. |
| Right-click a merge, navigate to a parent, then open and cancel Reset. | Parent selection identifies both revisions. Reset names the branch, revision and effects. Prioritize explicit confirmation and parent navigation in MAR-71. |
| Open the branch selector and Create Branch; inspect the project tree. | Upstream actions, checkout choice and file-type icons inform MAR-63, MAR-65 and MAR-69. |
| Open Project tool-window options and Window → Layouts. Open two terminal tabs, hide the panel with − and reopen it. | Move/resize controls and named layouts inform MAR-66 and MAR-77. Both terminal tabs survive hiding, as in MAR-68. |

The highest priority is read-only review and safe, explicit Git actions. Named layouts and saved queries are lower priority because they complement existing navigation. The review did not test persistence after restarting WebStorm or save a new layout profile. These remain possible follow-up checks. The notes in Linear MAR-72 contain the original observations.
