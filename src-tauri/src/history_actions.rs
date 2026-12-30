use super::{git, optional_git, revisions};
use serde_json::{json, Value};
use std::path::Path;

pub fn in_progress(repo: &Path) -> String {
    let dir = optional_git(repo, &["rev-parse", "--absolute-git-dir"]);
    if dir.trim().is_empty() {
        return String::new();
    }
    operation_at(Path::new(dir.trim()))
}

pub fn operation_at(dir: &Path) -> String {
    for (name, marker) in [
        ("rebase", "rebase-merge"),
        ("rebase", "rebase-apply"),
        ("cherry-pick", "CHERRY_PICK_HEAD"),
        ("revert", "REVERT_HEAD"),
        ("merge", "MERGE_HEAD"),
    ] {
        if dir.join(marker).exists() {
            return name.into();
        }
    }
    String::new()
}
fn unpublished_head(repo: &Path) -> Result<(), String> {
    revisions::commit(repo, "HEAD")?;
    let remote = git(repo, &["branch", "-r", "--contains", "HEAD"])?;
    if !remote.trim().is_empty() {
        return Err("HEAD is reachable from a remote-tracking branch. Use revert instead.".into());
    }
    Ok(())
}
pub fn run(repo: &Path, action: &str, arg: &str) -> Result<Value, String> {
    match action {
        "cherry_pick" | "revert" => {
            if !in_progress(repo).is_empty() {
                return Err("Finish the current Git operation first.".into());
            }
            let hash = revisions::commit(repo, arg)?;
            if action == "cherry_pick" {
                git(repo, &["cherry-pick", &hash])?;
            } else {
                git(repo, &["revert", "--no-edit", &hash])?;
            }
        }
        "amend" => {
            unpublished_head(repo)?;
            if arg.trim().is_empty() {
                return Err("Enter a commit message".into());
            }
            git(repo, &["commit", "--amend", "-m", arg])?;
        }
        "undo" => {
            unpublished_head(repo)?;
            if !git(repo, &["diff", "--cached", "--name-only"])?
                .trim()
                .is_empty()
            {
                return Err("Unstage existing changes before undoing the last commit.".into());
            }
            revisions::commit(repo, "HEAD^")?;
            git(repo, &["reset", "--soft", "HEAD^"])?;
        }
        "continue" | "abort" => {
            let op = in_progress(repo);
            if !["merge", "cherry-pick", "revert", "rebase"].contains(&op.as_str()) {
                return Err("No supported Git operation is in progress.".into());
            }
            if op == "rebase" && super::rebase::finish(repo, action == "abort")? {
                return Ok(json!(true));
            }
            let flag = if action == "continue" {
                "--continue"
            } else {
                "--abort"
            };
            git(repo, &["-c", "core.editor=true", &op, flag])?;
        }
        _ => return Err("Unknown history action".into()),
    }
    Ok(json!(true))
}
