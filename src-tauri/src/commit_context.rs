use super::{blob_preview, checked_file, git, history_actions, revisions, run};
use serde_json::{json, Value};
use std::{fs::OpenOptions, io::Write, path::Path};

pub fn info(repo: &Path, target: &str) -> Result<Value, String> {
    let hash = revisions::commit(repo, target)?;
    let raw = git(repo, &["show", "-s", "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s", "--date=iso-strict", &hash])?;
    let f: Vec<_> = raw.trim_end().split('\x1f').collect();
    if f.len() != 5 { return Err("Invalid commit metadata".into()); }
    Ok(json!({"hash":f[0],"parents":f[1],"author":f[2],"date":f[3],"subject":f[4]}))
}

pub fn children(repo: &Path, target: &str) -> Result<Value, String> {
    let hash = revisions::commit(repo, target)?;
    let graph = git(repo, &["rev-list", "--all", "--children"])?;
    let children: Vec<_> = graph.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        (words.next() == Some(hash.as_str())).then(|| words.map(str::to_owned).collect())
    }).unwrap_or_default();
    let rows: Vec<Value> = children.iter().take(100).map(|child| info(repo, child)).collect::<Result<_,_>>()?;
    Ok(json!(rows))
}

pub fn tree(repo: &Path, target: &str) -> Result<Value, String> {
    let hash = revisions::commit(repo, target)?;
    let raw = run(repo, &["ls-tree", "-r", "--name-only", "-z", &hash])?;
    let paths: Vec<_> = raw.split(|b| *b == 0).filter(|p| !p.is_empty())
        .map(|p| String::from_utf8_lossy(p).into_owned()).collect();
    Ok(json!({"paths":paths.iter().take(5000).collect::<Vec<_>>(),"truncated":paths.len()>5000}))
}

fn valid_path(path: &str) -> bool {
    !path.is_empty() && !path.contains(['\\', ':', '\0']) &&
        Path::new(path).components().all(|c| matches!(c, std::path::Component::Normal(_)))
}

pub fn file(repo: &Path, target: &str, path: &str, local: bool) -> Result<Value, String> {
    if !valid_path(path) { return Err("Invalid repository file path".into()); }
    let hash = revisions::commit(repo, target)?;
    let original = blob_preview::from_git(repo, &format!("{hash}:{path}"))?;
    if !local { return Ok(blob_preview::pair(blob_preview::Preview::Text(String::new()), original)); }
    let modified = if repo.join(path).exists() {
        blob_preview::from_file(&checked_file(repo, path)?)?
    } else { blob_preview::Preview::Text(String::new()) };
    Ok(blob_preview::pair(original, modified))
}

pub fn compare(repo: &Path, target: &str) -> Result<Value, String> {
    let hash = revisions::commit(repo, target)?;
    let raw = run(repo, &["diff", "--no-renames", "--name-status", "-z", &hash, "--"])?;
    let fields: Vec<_> = raw.split(|b| *b == 0).filter(|p| !p.is_empty()).collect();
    let files: Vec<_> = fields.chunks_exact(2).map(|p|
        json!({"status":String::from_utf8_lossy(p[0]),"path":String::from_utf8_lossy(p[1])})).collect();
    Ok(json!(files))
}

pub fn action(repo: &Path, target: &str, options: &str) -> Result<Value, String> {
    let hash = revisions::commit(repo, target)?;
    let options: Value = serde_json::from_str(options).map_err(|e| e.to_string())?;
    let field = |key: &str| options[key].as_str().unwrap_or("");
    match field("operation") {
        "branch" | "tag" => {
            let name = field("name").trim();
            let prefix = if field("operation") == "branch" { "refs/heads/" } else { "refs/tags/" };
            if name.is_empty() || name.starts_with('-') || name == "HEAD" || name.contains(['\n','\r','\0']) {
                return Err("Invalid reference name".into());
            }
            git(repo, &["check-ref-format", &format!("{prefix}{name}")])?;
            git(repo, &[field("operation"), "--", name, &hash])?;
        }
        "checkout" | "reset" => {
            if !history_actions::in_progress(repo).is_empty() ||
                !git(repo, &["status", "--porcelain", "--untracked-files=normal"])?.trim().is_empty() {
                return Err("Commit or stash local changes and finish the current Git operation first".into());
            }
            if field("operation") == "checkout" {
                git(repo, &["switch", "--detach", &hash])?;
            } else {
                if git(repo, &["symbolic-ref", "--quiet", "HEAD"]).is_err() {
                    return Err("Select a local branch before resetting".into());
                }
                let mode = field("mode");
                if !["soft", "mixed", "keep"].contains(&mode) { return Err("Invalid reset mode".into()); }
                let head = revisions::commit(repo, "HEAD")?;
                let published = !git(repo, &["branch", "-r", "--contains", &head])?.trim().is_empty();
                if published && options["allowPublished"] != true {
                    return Err("Confirm rewriting published history first".into());
                }
                git(repo, &["update-ref", &format!("refs/branchdesk/commit-backups/{head}"), &head])?;
                git(repo, &["reset", &format!("--{mode}"), &hash])?;
            }
        }
        "patch" => {
            let path = Path::new(field("destination"));
            if !path.is_absolute() || !path.extension().is_some_and(|ext| ext == "patch" || ext == "diff") {
                return Err("Choose an absolute .patch or .diff file".into());
            }
            let patch = run(repo, &["show", "--format=fuller", "--diff-merges=first-parent", "--binary", "--no-ext-diff", &hash, "--"])?;
            if patch.len() > 2 * 1024 * 1024 { return Err("Patch exceeds the 2 MiB export limit".into()); }
            let mut file = OpenOptions::new().write(true).create_new(true).open(path).map_err(|e| e.to_string())?;
            file.write_all(&patch).map_err(|e| e.to_string())?;
        }
        _ => return Err("Unknown commit operation".into()),
    }
    Ok(json!(true))
}
