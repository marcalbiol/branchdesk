use super::{background_command, git, history_actions, revisions};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Stdio,
};

fn state_dir(repo: &Path) -> Result<PathBuf, String> {
    let dir = git(repo, &["rev-parse", "--absolute-git-dir"])?;
    Ok(Path::new(dir.trim()).join("branchdesk-rebase"))
}

fn plan(repo: &Path, base: &str) -> Result<Value, String> {
    let base = revisions::commit(repo, base)?;
    let head = revisions::commit(repo, "HEAD")?;
    git(repo, &["merge-base", "--is-ancestor", &base, &head])?;
    if base == head {
        return Err("Base must precede HEAD".into());
    }
    let range = format!("{base}..{head}");
    if !git(repo, &["rev-list", "--merges", &range])?
        .trim()
        .is_empty()
    {
        return Err("Rebasing merge commits is not supported yet".into());
    }
    let raw = git(repo, &["log", "--reverse", "--format=%H%x1f%s%x1e", &range])?;
    let commits: Vec<Value> = raw
        .split('\x1e')
        .filter_map(|row| {
            let (hash, subject) = row.trim_start_matches(['\n', '\r']).split_once('\x1f')?;
            Some(json!({"hash":hash,"subject":subject}))
        })
        .collect();
    if commits.len() > 200 {
        return Err("Choose a base within 200 commits".into());
    }
    let remote_commits: std::collections::HashSet<String> =
        git(repo, &["rev-list", "--remotes", "--not", &base])?
            .lines()
            .map(str::to_owned)
            .collect();
    let published = commits.iter().any(|c| {
        c["hash"]
            .as_str()
            .is_some_and(|h| remote_commits.contains(h))
    });
    Ok(
        json!({"base":base,"head":head,"commits":commits,"published":published,
        "backup":format!("refs/branchdesk/rebase-backups/{head}")}),
    )
}

fn shell_quote_executable() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let path = exe
        .to_string_lossy()
        .replace('\\', "/")
        .replace('\'', "'\\''");
    Ok(format!("'{path}' --branchdesk-editor"))
}

// Git invokes the application as its sequence and message editor.
pub fn editor(args: &[String]) -> Result<(), String> {
    let kind = args.first().ok_or("Missing editor kind")?;
    let target = Path::new(args.get(1).ok_or("Missing editor file")?);
    let state =
        PathBuf::from(std::env::var_os("BRANCHDESK_REBASE_STATE").ok_or("Missing rebase state")?);
    match kind.as_str() {
        "sequence" => {
            fs::copy(state.join("todo"), target).map_err(|e| e.to_string())?;
        }
        "message" => {
            // Git can also open an editor after resolving a picked commit.
            // Keep its existing message unless the current instruction requests one.
            let done = state
                .parent()
                .ok_or("Missing Git directory")?
                .join("rebase-merge")
                .join("done");
            let instructions = fs::read_to_string(done).map_err(|e| e.to_string())?;
            let action = instructions
                .lines()
                .rev()
                .find(|line| !line.trim().is_empty())
                .and_then(|line| line.split_whitespace().next())
                .unwrap_or("");
            if action != "reword" && action != "squash" {
                return Ok(());
            }
            let cursor_file = state.join("cursor");
            let cursor: usize = fs::read_to_string(&cursor_file)
                .map_err(|e| e.to_string())?
                .trim()
                .parse()
                .map_err(|_| "Invalid editor cursor")?;
            let message =
                fs::read(state.join(format!("message-{cursor}"))).map_err(|e| e.to_string())?;
            fs::write(target, message).map_err(|e| e.to_string())?;
            fs::write(cursor_file, (cursor + 1).to_string()).map_err(|e| e.to_string())?;
        }
        _ => return Err("Unknown editor mode".into()),
    }
    Ok(())
}

fn run_git(repo: &Path, args: &[&str], state: &Path, editor: &str) -> Result<(), String> {
    let out = background_command("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .env("GIT_SEQUENCE_EDITOR", format!("{editor} sequence"))
        .env("GIT_EDITOR", format!("{editor} message"))
        .env("BRANCHDESK_REBASE_STATE", state)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string());
    crate::git_console::record(repo, args, &out);
    let out = out?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn preview(repo: &Path, base: &str) -> Result<Value, String> {
    plan(repo, base)
}

pub fn start(repo: &Path, payload: Value) -> Result<Value, String> {
    start_with_editor(repo, payload, shell_quote_executable()?)
}
fn start_with_editor(repo: &Path, payload: Value, editor: String) -> Result<Value, String> {
    if !history_actions::in_progress(repo).is_empty() {
        return Err("Finish the current operation first".into());
    }
    if !git(
        repo,
        &["status", "--porcelain=v1", "--untracked-files=normal"],
    )?
    .trim()
    .is_empty()
    {
        return Err("Commit or stash all changes before rebasing".into());
    }
    if git(repo, &["branch", "--show-current"])?.trim().is_empty() {
        return Err("Check out a branch first".into());
    }
    let p = plan(repo, payload["base"].as_str().ok_or("Missing base")?)?;
    if payload["head"] != p["head"] {
        return Err("HEAD changed. Refresh the plan".into());
    }
    if p["published"] == true && payload["allowPublished"] != true {
        return Err("This branch is reachable from a remote-tracking ref. Confirm rewriting published history".into());
    }
    let commits = p["commits"].as_array().unwrap();
    let entries = payload["entries"].as_array().ok_or("Missing plan")?;
    if entries.len() != commits.len() {
        return Err("Plan must include every commit".into());
    }
    let mut seen = std::collections::HashSet::new();
    let mut todo = String::new();
    let mut messages = Vec::new();
    let mut has_parent = false;
    for (index, entry) in entries.iter().enumerate() {
        let hash = entry["hash"].as_str().ok_or("Missing hash")?;
        if !commits.iter().any(|c| c["hash"] == hash) || !seen.insert(hash) {
            return Err("Invalid or duplicate commit".into());
        }
        let action = entry["action"].as_str().ok_or("Missing action")?;
        if !["pick", "reword", "squash", "fixup", "drop"].contains(&action) {
            return Err("Invalid action".into());
        }
        if ["squash", "fixup"].contains(&action) && !has_parent {
            return Err("Squash and fixup need a preceding commit".into());
        }
        if action == "squash"
            && entries
                .get(index + 1)
                .and_then(|e| e["action"].as_str())
                .is_some_and(|next| next == "squash" || next == "fixup")
        {
            return Err("Place squash last in a squash/fixup group".into());
        }
        if ["reword", "squash"].contains(&action) {
            let message = entry["message"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .ok_or("Enter a commit message")?;
            messages.push(message.to_string());
        }
        if action != "drop" {
            has_parent = true;
        }
        todo.push_str(&format!("{action} {hash}\n"));
    }
    if !has_parent {
        return Err("Keep at least one commit".into());
    }
    let state = state_dir(repo)?;
    fs::create_dir(&state)
        .map_err(|_| "Rebase state already exists. Inspect the repository before retrying.")?;
    let setup = (|| -> Result<(), String> {
        fs::write(state.join("todo"), todo).map_err(|e| e.to_string())?;
        fs::write(state.join("cursor"), "0").map_err(|e| e.to_string())?;
        for (i, message) in messages.iter().enumerate() {
            fs::write(state.join(format!("message-{i}")), message).map_err(|e| e.to_string())?;
        }
        git(
            repo,
            &[
                "update-ref",
                p["backup"].as_str().unwrap(),
                p["head"].as_str().unwrap(),
            ],
        )?;
        Ok(())
    })();
    if let Err(e) = setup {
        let _ = fs::remove_dir_all(&state);
        return Err(e);
    }
    let result = run_git(
        repo,
        &[
            "-c",
            "rebase.updateRefs=false",
            "-c",
            "rebase.autoStash=false",
            "rebase",
            "-i",
            "--no-autosquash",
            "--no-fork-point",
            p["base"].as_str().unwrap(),
        ],
        &state,
        &editor,
    );
    if history_actions::in_progress(repo).is_empty() {
        let _ = fs::remove_dir_all(&state);
    }
    result.map(|_| json!({"backup":p["backup"]}))
}

pub fn finish(repo: &Path, abort: bool) -> Result<bool, String> {
    finish_with_editor(repo,abort,&shell_quote_executable()?)
}
fn finish_with_editor(repo:&Path,abort:bool,editor:&str)->Result<bool,String> {
    let state = state_dir(repo)?;
    if !state.is_dir() {
        return Ok(false);
    }
    let result = run_git(
        repo,
        &[
            "-c",
            "rebase.updateRefs=false",
            "rebase",
            if abort { "--abort" } else { "--continue" },
        ],
        &state,
        editor,
    );
    if history_actions::in_progress(repo).is_empty() {
        let _ = fs::remove_dir_all(state);
    }
    result.map(|_| true)
}

#[cfg(test)]
pub fn test_finish(repo:&Path,abort:bool,editor:&str)->Result<bool,String> {
    finish_with_editor(repo,abort,editor)
}

#[cfg(test)]
pub fn test_plan(repo: &Path, base: &str) -> Result<Value, String> {
    plan(repo, base)
}

#[cfg(test)]
pub fn test_start(repo: &Path, payload: Value, editor: String) -> Result<Value, String> {
    start_with_editor(repo, payload, editor)
}
