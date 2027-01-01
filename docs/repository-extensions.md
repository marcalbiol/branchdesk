# Repository extensions

Open Repository tools and select Submodules / LFS / Flow. The view reports initialized submodules, their expected revisions and local changes. Initialization and updates require confirmation and can contact the configured submodule remote. Updates refuse to change dirty submodules.

Git LFS must be installed to inspect, fetch or pull LFS objects. Pull requires a clean working tree. Fetch and pull are explicit network operations.

Git Flow uses the repository's `gitflow.branch.*` and `gitflow.prefix.*` settings, with main or master and develop as defaults. Start creates and checks out a feature, release or hotfix branch. Finish merges the current matching branch into its configured bases. Release and hotfix require a new tag. Source branches are retained, and no push is performed. Resolve any merge conflict in the displayed branch before continuing.
