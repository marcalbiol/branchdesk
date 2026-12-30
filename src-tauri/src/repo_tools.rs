use super::{git, revisions, run};
use serde_json::{json, Value};
use std::path::{Component, Path};

fn name(repo: &Path, value: &str, tag: bool) -> Result<(), String> {
    if value.is_empty() || value.starts_with('-') || value.contains(['\n', '\r', '\0']) {
        return Err("Invalid reference name".into());
    }
    let full = format!("refs/{}/{}", if tag { "tags" } else { "heads" }, value);
    git(repo, &["check-ref-format", &full])?;
    Ok(())
}

pub fn worktrees(repo: &Path) -> Result<Value, String> {
    let raw = git(repo, &["worktree", "list", "--porcelain", "-z"])?;
    let entries: Vec<Value> = raw
        .split("\0\0")
        .filter_map(|record| {
            let mut path = "";
            let mut head = "";
            let mut branch = "";
            let mut locked = false;
            let mut bare = false;
            for field in record.split('\0') {
                if let Some(v) = field.strip_prefix("worktree ") {
                    path = v;
                } else if let Some(v) = field.strip_prefix("HEAD ") {
                    head = v;
                } else if let Some(v) = field.strip_prefix("branch ") {
                    branch = v.strip_prefix("refs/heads/").unwrap_or(v);
                } else if field == "locked" || field.starts_with("locked ") {
                    locked = true;
                } else if field == "bare" {
                    bare = true;
                }
            }
            if path.is_empty() {
                None
            } else {
                Some(json!({"path":path,"head":head,"branch":branch,"locked":locked,"bare":bare}))
            }
        })
        .collect();
    Ok(json!(entries))
}

pub fn worktree_action(
    repo: &Path,
    action: &str,
    path: &str,
    branch: &str,
) -> Result<Value, String> {
    if action == "worktree_add" {
        if !Path::new(path).is_absolute() || Path::new(path).exists() || path.contains('\0') {
            return Err("Choose an absolute path that does not exist".into());
        }
        name(repo, branch, false)?;
        git(
            repo,
            &["show-ref", "--verify", &format!("refs/heads/{branch}")],
        )?;
        git(repo, &["worktree", "add", "--", path, branch])?;
    } else {
        let list = worktrees(repo)?;
        let entry = list
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["path"] == path)
            .ok_or("Worktree list changed. Refresh first.")?;
        match action {
            "worktree_remove" => {
                if entry["locked"] == true {
                    return Err("Unlock the worktree before removing it".into());
                }
                git(repo, &["worktree", "remove", "--", path])?;
            }
            "worktree_lock" => {
                git(repo, &["worktree", "lock", "--", path])?;
            }
            "worktree_unlock" => {
                git(repo, &["worktree", "unlock", "--", path])?;
            }
            _ => return Err("Unknown worktree action".into()),
        }
    }
    worktrees(repo)
}

pub fn reflog(repo: &Path) -> Result<Value, String> {
    let raw = git(
        repo,
        &[
            "reflog",
            "show",
            "-n",
            "200",
            "--format=%H%x1f%gd%x1f%gs%x1e",
            "HEAD",
        ],
    )?;
    let entries: Vec<Value> = raw
        .split('\x1e')
        .filter_map(|row| {
            let f: Vec<&str> = row.trim_start_matches(['\n', '\r']).split('\x1f').collect();
            if f.len() == 3 {
                Some(json!({"hash":f[0],"reference":f[1],"message":f[2]}))
            } else {
                None
            }
        })
        .collect();
    Ok(json!(entries))
}

pub fn recover_branch(repo: &Path, branch: &str, reference: &str) -> Result<Value, String> {
    name(repo, branch, false)?;
    let hash = revisions::commit(repo, reference)?;
    git(repo, &["branch", "--", branch, &hash])?;
    Ok(json!(true))
}

pub fn blame(repo: &Path, path: &str) -> Result<Value, String> {
    if path.is_empty()
        || Path::new(path).is_absolute()
        || Path::new(path)
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
    {
        return Err("Invalid repository path".into());
    }
    let raw = run(
        repo,
        &[
            "--literal-pathspecs",
            "blame",
            "--line-porcelain",
            "--",
            path,
        ],
    )?;
    let text = String::from_utf8_lossy(&raw);
    let mut lines = Vec::new();
    let mut hash = String::new();
    let mut number = 0usize;
    let mut author = String::new();
    let mut subject = String::new();
    for line in text.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() >= 3
            && matches!(fields[0].len(), 40 | 64)
            && fields[0].bytes().all(|b| b.is_ascii_hexdigit())
        {
            hash = fields[0].to_string();
            number = fields[2].parse().unwrap_or(0);
            author.clear();
            subject.clear();
        } else if let Some(v) = line.strip_prefix("author ") {
            author = v.to_string();
        } else if let Some(v) = line.strip_prefix("summary ") {
            subject = v.to_string();
        } else if let Some(v) = line.strip_prefix('\t') {
            lines.push(
                json!({"hash":hash,"line":number,"author":author,"subject":subject,"text":v}),
            );
        }
    }
    Ok(json!(lines))
}

pub fn tags(repo: &Path) -> Result<Value, String> {
    let raw = git(
        repo,
        &[
            "for-each-ref",
            "--format=%(refname:strip=2)%1f%(objectname)%1f%(subject)",
            "refs/tags/",
        ],
    )?;
    let entries: Vec<Value> = raw
        .lines()
        .filter_map(|row| {
            let f: Vec<&str> = row.split('\x1f').collect();
            if f.len() == 3 {
                Some(json!({"name":f[0],"hash":f[1],"subject":f[2]}))
            } else {
                None
            }
        })
        .collect();
    Ok(json!(entries))
}

pub fn tag_action(repo: &Path, action: &str, tag: &str, reference: &str) -> Result<Value, String> {
    name(repo, tag, true)?;
    match action {
        "tag_create" => {
            let hash = revisions::commit(
                repo,
                if reference.is_empty() {
                    "HEAD"
                } else {
                    reference
                },
            )?;
            git(repo, &["tag", "--", tag, &hash])?;
        }
        "tag_delete" => {
            git(repo, &["tag", "-d", "--", tag])?;
        }
        _ => return Err("Unknown tag action".into()),
    }
    tags(repo)
}
