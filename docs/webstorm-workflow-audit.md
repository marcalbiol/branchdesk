# WebStorm workflow audit

## Evidence and scope

The user supplied nine WebStorm screenshots covering the Git toolbar, tool-window rail, branch creation, layout arrangement, branch browsing, terminal tabs, file icons, commit search/filtering, and commit context actions. WebStorm was not installed or running in the available desktop inventory on 2026-12-30, so this pass uses those screenshots and JetBrains' current public help pages. A live interaction pass remains open for when WebStorm is available.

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

## Follow-up for a live WebStorm session

When available, inspect the installed version and theme, then verify the exact toolbar and context-menu actions against a disposable repository. Record keyboard navigation, disabled states, confirmation behavior, branch/path filters, multi-root behavior, and whether tabs/layout preferences persist after restart. Avoid copying code, artwork or branding. Use the interaction patterns as a usability reference.
