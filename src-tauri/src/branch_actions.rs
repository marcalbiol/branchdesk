use super::{git, history_actions, revisions};
use serde_json::{json, Value};
use std::path::Path;

fn branch_name(repo: &Path, name: &str) -> Result<String, String> {
    if name.is_empty()
        || name.starts_with('-')
        || name == "HEAD"
        || name.contains(['\n', '\r', '\0'])
    {
        return Err("Invalid branch name".into());
    }
    let reference = format!("refs/heads/{name}");
    git(repo, &["check-ref-format", &reference])?;
    Ok(reference)
}

fn local(repo: &Path, name: &str) -> Result<String, String> {
    let reference = branch_name(repo, name)?;
    git(repo, &["show-ref", "--verify", &reference])?;
    Ok(reference)
}

fn remote(repo: &Path, name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.starts_with('-')
        || !git(repo, &["remote"])?.lines().any(|r| r == name)
    {
        return Err("Select an existing remote".into());
    }
    Ok(())
}

fn current(repo: &Path) -> String {
    super::optional_git(repo, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .trim()
        .to_owned()
}

fn info(repo: &Path, name: &str) -> Result<Value, String> {
    let reference = local(repo, name)?;
    let format =
        "--format=%(refname)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)";
    let raw = git(repo, &["for-each-ref", format, &reference])?;
    let row = raw
        .lines()
        .find(|r| r.split('\0').next() == Some(reference.as_str()))
        .ok_or("Branch no longer exists")?;
    let fields: Vec<&str> = row.split('\0').collect();
    if fields.len() != 4 {
        return Err("Invalid branch metadata".into());
    }
    let remotes = git(repo, &["remote"])?;
    let remote_refs = git(
        repo,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(symref)",
            "refs/remotes/",
        ],
    )?;
    let remote_branches: Vec<&str> = remote_refs
        .lines()
        .filter_map(|line| {
            let (reference, symref) = line.split_once('\0')?;
            symref.is_empty().then_some(reference)
        })
        .collect();
    let worktrees = super::repo_tools::worktrees(repo)?;
    let checkout_path = worktrees.as_array().and_then(|entries| {
        entries.iter().find(|entry| entry["branch"] == name)
            .and_then(|entry| entry["path"].as_str())
    });
    Ok(
        json!({"current":current(repo)==name,"checkedOut":checkout_path.is_some(),"worktreePath":checkout_path,"upstream":fields[1],
        "remote":fields[2],"remoteRef":fields[3],"remotes":remotes.lines().collect::<Vec<_>>(),
        "remoteBranches":remote_branches}),
    )
}

fn clean(repo: &Path) -> Result<(), String> {
    if !history_actions::in_progress(repo).is_empty() {
        return Err("Finish the current Git operation first".into());
    }
    if !git(repo, &["status", "--porcelain", "--untracked-files=normal"])?
        .trim()
        .is_empty()
    {
        return Err("Commit or stash local changes first".into());
    }
    Ok(())
}

fn backup(repo: &Path, head: &str) -> Result<(), String> {
    let reference = format!("refs/branchdesk/branch-backups/{head}");
    git(repo, &["update-ref", &reference, head])?;
    Ok(())
}

pub fn run(repo: &Path, action: &str, name: &str, value: &str) -> Result<Value, String> {
    match action {
        "branch_info" => return info(repo, name),
        "remote_list" => {
            let raw = git(repo, &["for-each-ref", "--format=%(refname)%00%(symref)", "refs/remotes/"])?;
            let names: Vec<&str> = raw.lines().filter_map(|line| {
                let (reference, symref) = line.split_once('\0')?;
                if !symref.is_empty() { return None; }
                reference.strip_prefix("refs/remotes/")
            }).collect();
            return Ok(json!(names));
        }
        "branch_log" | "tag_log" | "remote_log" => {
            let reference = if action != "branch_log" {
                if name.is_empty() || name.starts_with('-') || name.contains(['\n', '\r', '\0']) {
                    return Err("Invalid reference name".into());
                }
                let prefix = if action == "tag_log" { "refs/tags/" } else { "refs/remotes/" };
                let reference = format!("{prefix}{name}");
                git(repo, &["check-ref-format", &reference])?;
                git(repo, &["show-ref", "--verify", &reference])?;
                reference
            } else {
                local(repo, name)?
            };
            let offset: usize = value.parse().map_err(|_| "Invalid history offset")?;
            if offset > 1_000_000 {
                return Err("History offset exceeds limit".into());
            }
            let skip = format!("--skip={offset}");
            let raw = git(
                repo,
                &[
                    "log",
                    "--topo-order",
                    "-100",
                    &skip,
                    "--date=iso-strict",
                    "--decorate=full",
                    "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1f%D%x1e",
                    &reference,
                    "--",
                ],
            )?;
            let entries: Vec<Value> = raw.split('\x1e').filter_map(|row| {
                let f: Vec<&str> = row.trim_start_matches(['\n','\r']).split('\x1f').collect();
                (f.len()==6).then(|| json!({"hash":f[0],"parents":f[1],"author":f[2],"date":f[3],"subject":f[4],"refs":f[5]}))
            }).collect();
            return Ok(json!(entries));
        }
        "branch_create" => {
            branch_name(repo, name)?;
            let source = local(repo, value)?;
            git(repo, &["branch", "--", name, &source])?;
        }
        "branch_rename" => {
            local(repo, name)?;
            branch_name(repo, value)?;
            git(repo, &["branch", "-m", "--", name, value])?;
        }
        "branch_delete" | "branch_delete_force" => {
            let reference = local(repo, name)?;
            // Git refuses to delete unmerged or checked-out branches.
            if action == "branch_delete_force" {
                let head = revisions::commit(repo, &reference)?;
                backup(repo, &head)?;
                git(repo, &["branch", "-D", "--", name])?;
            } else {
                git(repo, &["branch", "-d", "--", name])?;
            }
        }
        "branch_upstream" => {
            local(repo, name)?;
            if value.is_empty() {
                git(repo, &["branch", "--unset-upstream", "--", name])?;
            } else {
                if !value.starts_with("refs/remotes/") || value.contains(['\n', '\r', '\0']) {
                    return Err("Select a remote-tracking branch".into());
                }
                git(repo, &["show-ref", "--verify", value])?;
                git(
                    repo,
                    &["branch", &format!("--set-upstream-to={value}"), "--", name],
                )?;
            }
        }
        "branch_push" | "branch_remote_delete" | "branch_fetch" => {
            let source = local(repo, name)?;
            let args: Value = serde_json::from_str(value).map_err(|e| e.to_string())?;
            let r = args["remote"].as_str().ok_or("Select a remote")?;
            let dest = args["destination"]
                .as_str()
                .ok_or("Enter a remote branch name")?;
            remote(repo, r)?;
            let target = branch_name(repo, dest)?;
            if action == "branch_fetch" {
                git(repo, &["fetch", "--", r, &target])?;
            } else if action == "branch_remote_delete" {
                git(repo, &["push", "--", r, &format!(":{target}")])?;
            } else {
                let spec = format!("{source}:{target}");
                if args["setUpstream"] == true {
                    git(repo, &["push", "--set-upstream", "--", r, &spec])?;
                } else {
                    git(repo, &["push", "--", r, &spec])?;
                }
            }
        }
        "branch_pull" => {
            let data = info(repo, name)?;
            if data["current"] != true {
                return Err("Check out this branch before pulling".into());
            }
            let r = data["remote"].as_str().unwrap_or("");
            let target = data["remoteRef"].as_str().unwrap_or("");
            remote(repo, r)?;
            if !target.starts_with("refs/heads/") {
                return Err("No remote branch upstream".into());
            }
            clean(repo)?;
            git(repo, &["pull", "--ff-only", "--", r, target])?;
        }
        "branch_merge_current" | "branch_rebase_onto_current" => {
            let target = local(repo, name)?;
            clean(repo)?;
            let original = current(repo);
            if original.is_empty() || original == name {
                return Err("Select another branch with an active local branch".into());
            }
            let base = local(repo, &original)?;
            if action == "branch_rebase_onto_current" {
                let head = revisions::commit(repo, &target)?;
                let candidates: std::collections::HashSet<String> =
                    git(repo, &["rev-list", &head, "--not", &base])?
                        .lines()
                        .map(str::to_owned)
                        .collect();
                let published = git(repo, &["rev-list", "--remotes", "--not", &base])?
                    .lines()
                    .any(|hash| candidates.contains(hash));
                if published && value != "allow-published" {
                    return Err("Selected branch contains published commits. Explicit acknowledgement is required".into());
                }
                backup(repo, &head)?;
            }
            git(repo, &["switch", "--", name])?;
            if action == "branch_merge_current" {
                git(repo, &["merge", "--no-edit", "--", &base])?;
            } else {
                git(repo, &["-c", "core.editor=true", "rebase", &base])?;
            }
        }
        "branch_rebase" | "branch_reset" => {
            let target = local(repo, name)?;
            clean(repo)?;
            if current(repo).is_empty() || current(repo) == name {
                return Err("Select another branch with an active local branch".into());
            }
            let head = revisions::commit(repo, "HEAD")?;
            let candidates: std::collections::HashSet<String> =
                git(repo, &["rev-list", &head, "--not", &target])?
                    .lines()
                    .map(str::to_owned)
                    .collect();
            let published = git(repo, &["rev-list", "--remotes", "--not", &target])?
                .lines()
                .any(|hash| candidates.contains(hash));
            if published && value != "allow-published" {
                return Err(
                    "Current HEAD is published. Explicit acknowledgement is required".into(),
                );
            }
            backup(repo, &head)?;
            if action == "branch_rebase" {
                git(repo, &["-c", "core.editor=true", "rebase", &target])?;
            } else {
                git(repo, &["reset", "--keep", &target])?;
            }
        }
        _ => return Err("Unknown branch action".into()),
    }
    Ok(json!(true))
}
