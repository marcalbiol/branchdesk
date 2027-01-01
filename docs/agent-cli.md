# Workspace CLI

The experimental CLI uses an explicit JSON workspace file. It does not read or export desktop credentials or browser storage. Project paths are relative to the workspace file.

```json
{
  "projects": [
    {"name":"example", "path":"../example", "profiles":[
      {"name":"build", "executable":"node", "args":["build.mjs"], "cwd":"."}
    ]}
  ]
}
```

Run `node bin/branchdesk.mjs --workspace workspace.json workspace list` to list projects. Other commands are `worktree list example`, `profiles list example`, `status example` and `review example`. Status and review accept `--worktree <path>` for a worktree belonging to the project. Review prints tracked and staged diffs and lists untracked files.

Use `agent launch codex example --confirm` or `agent launch claude example --confirm` to start an installed agent interactively. `profile run example build --confirm` starts a profile using its executable and argument array. Both commands report process completion and exit status. Profiles with environment values or secret references are rejected. The CLI performs no Git writes or remote operations of its own. Review the permissions and commands of agents and profiles before launching them.
