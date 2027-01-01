use super::{git, git_path, revisions, run};
use serde_json::{json, Value};
use std::{fs, path::{Component, Path, PathBuf}};

fn name(repo: &Path, value: &str, tag: bool) -> Result<(), String> {
    if value.is_empty() || value.starts_with('-') || value.contains(['\n', '\r', '\0']) {
        return Err("Invalid reference name".into());
    }
    let full = format!("refs/{}/{}", if tag { "tags" } else { "heads" }, value);
    git(repo, &["check-ref-format", &full])?;
    Ok(())
}

pub fn create_worktree(repo:&Path, path:&str, payload:&str) -> Result<Value,String> {
    let data:Value=serde_json::from_str(payload).map_err(|e|e.to_string())?;
    let branch=data["branch"].as_str().ok_or("Missing branch name")?;
    let hash=data["commit"].as_str().ok_or("Resolve the base revision first")?;
    let checkout=data["checkout"].as_bool().ok_or("Choose whether to check out files")?;
    if !matches!(hash.len(),40|64)||!hash.bytes().all(|c|c.is_ascii_hexdigit()) {
        return Err("Expected an exact commit hash".into());
    }
    let commit=revisions::commit(repo,hash)?;
    name(repo,branch,false)?;
    let target=Path::new(path);
    if !target.is_absolute()||target.exists()||path.contains('\0') {
        return Err("Choose an absolute path that does not exist".into());
    }
    if !target.parent().is_some_and(|p|p.is_dir()) {return Err("Parent directory must exist".into());}
    let mut args=vec!["worktree","add","-b",branch];
    if !checkout {args.push("--no-checkout");}
    args.extend(["--",path,&commit]);
    if let Err(error)=git(repo,&args) {
        let branch_created=git(repo,&["show-ref","--verify",&format!("refs/heads/{branch}")]).is_ok();
        return Err(format!("{error}. Branch present: {branch_created}; path present: {}. Inspect worktrees before retrying.",target.exists()));
    }
    worktrees(repo)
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
            let mut prunable = false;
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
                } else if field == "prunable" || field.starts_with("prunable ") {
                    prunable = true;
                }
            }
            if path.is_empty() {
                None
            } else {
                Some(json!({"path":path,"head":head,"branch":branch,"locked":locked,"bare":bare,"prunable":prunable}))
            }
        })
        .collect();
    Ok(json!(entries))
}

pub fn worktree_list(repo: &Path) -> Result<Value, String> {
    let mut list = worktrees(repo)?;
    for entry in list.as_array_mut().into_iter().flatten() {
        let path = Path::new(entry["path"].as_str().unwrap_or_default());
        let current = path == repo;
        let metadata = fs::metadata(path);
        let missing = metadata.as_ref().is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound);
        let unavailable = !missing && !metadata.is_ok_and(|m| m.is_dir());
        entry["current"] = json!(current);
        entry["missing"] = json!(missing);
        entry["unavailable"] = json!(unavailable);
    }
    Ok(list)
}

const WRONG_WORKTREE: &str = "Worktree path no longer belongs to this repository.";
const UNAVAILABLE_WORKTREE: &str = "Worktree path is missing or unavailable.";

#[derive(PartialEq, Eq)]
pub struct Checkout {
    pub root: PathBuf,
    pub git_dir: PathBuf,
    canonical_root: PathBuf,
    canonical_git_dir: PathBuf,
    common_dir: PathBuf,
}

fn checkout(path: &Path) -> Result<Checkout, String> {
    let canonical_root = fs::canonicalize(path).map_err(|_| UNAVAILABLE_WORKTREE)?;
    let path = git_path(&canonical_root);
    let flags = ["--show-toplevel", "--absolute-git-dir", "--git-common-dir"];
    let output = git(&path, &[
        "rev-parse", "--path-format=absolute", flags[0], flags[1], flags[2],
    ]).map_err(|_| WRONG_WORKTREE)?;
    let mut lines = output.lines();
    let [root, git_dir, common_dir] = match (lines.next(), lines.next(), lines.next(), lines.next()) {
        (Some(root), Some(dir), Some(common), None) => [root, dir, common].map(PathBuf::from),
        _ => {
            // A legal path can itself contain a newline. Ask for each path
            // separately and remove only the record terminator.
            let read = |flag| {
                git(&path, &["rev-parse", "--path-format=absolute", flag])
                    .map(|s| PathBuf::from(s.strip_suffix('\n').unwrap_or(&s)))
                    .map_err(|_| WRONG_WORKTREE)
            };
            [read(flags[0])?, read(flags[1])?, read(flags[2])?]
        }
    };
    if fs::canonicalize(&root).map_err(|_| WRONG_WORKTREE)? != canonical_root {
        return Err(WRONG_WORKTREE.into());
    }
    let canonical_git_dir = fs::canonicalize(&git_dir).map_err(|_| WRONG_WORKTREE)?;
    let common_dir = fs::canonicalize(common_dir).map_err(|_| WRONG_WORKTREE)?;
    Ok(Checkout { root, git_dir, canonical_root, canonical_git_dir, common_dir })
}

impl Checkout {
    pub fn recheck(&self, path: &Path) -> Result<(), String> {
        if self != &checkout(path)? {
            return Err(WRONG_WORKTREE.into());
        }
        Ok(())
    }
}

pub fn open_worktree(source: &Path, path: &str) -> Result<Checkout, String> {
    let source = checkout(source)?;
    let list = worktrees(&source.root)?;
    let entries = list.as_array().ok_or(WRONG_WORKTREE)?;
    let (index, entry) = entries.iter().enumerate()
        .find(|(_, entry)| entry["path"] == path)
        .ok_or("Worktree is no longer registered. Refresh the list and try again.")?;
    let path = Path::new(path);
    if !path.is_absolute() || entry["bare"] == true {
        return Err(UNAVAILABLE_WORKTREE.into());
    }
    let target = checkout(path)?;
    if target.common_dir != source.common_dir || entry["prunable"] == true {
        return Err(WRONG_WORKTREE.into());
    }
    // Linked checkouts have a separate admin directory that points back
    // to their .git file. A copied .git file still points to the other checkout.
    if index > 0 {
        let backlink = fs::read_to_string(target.git_dir.join("gitdir")).map_err(|_| WRONG_WORKTREE)?;
        let backlink = target.git_dir.join(backlink.strip_suffix('\n').unwrap_or(&backlink));
        if fs::canonicalize(backlink).map_err(|_| WRONG_WORKTREE)?
            != fs::canonicalize(path.join(".git")).map_err(|_| WRONG_WORKTREE)?
        {
            return Err(WRONG_WORKTREE.into());
        }
    }
    // Different registered paths must not resolve to the same checkout.
    if entries.iter().enumerate().any(|(i, entry)| {
        i != index && entry["path"].as_str()
            .and_then(|other| fs::canonicalize(other).ok())
            .is_some_and(|other| other == target.canonical_root)
    }) {
        return Err(WRONG_WORKTREE.into());
    }
    Ok(target)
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
