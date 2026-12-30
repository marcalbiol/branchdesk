use super::{git, run};
use serde_json::{json, Value};
use std::path::Path;

pub fn commit(repo: &Path, reference: &str) -> Result<String, String> {
    if reference.is_empty() || reference.contains(['\n', '\r', '\0']) {
        return Err("Invalid revision".into());
    }
    let spec = format!("{reference}^{{commit}}");
    let hash = git(repo, &["rev-parse", "--verify", "--end-of-options", &spec])?;
    let hash = hash.trim();
    if !matches!(hash.len(), 40 | 64) || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid commit identifier".into());
    }
    Ok(hash.to_string())
}

pub fn files(repo: &Path, target: &str, base: &str) -> Result<Value, String> {
    let target = commit(repo, target)?;
    let base = if base.is_empty() {
        git(repo, &["rev-list", "--parents", "-n", "1", &target])?
            .split_whitespace()
            .nth(1)
            .unwrap_or("")
            .to_string()
    } else {
        commit(repo, base)?
    };
    let raw = if base.is_empty() {
        run(
            repo,
            &[
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--find-renames",
                "--name-status",
                "-r",
                "-z",
                &target,
            ],
        )?
    } else {
        run(
            repo,
            &[
                "diff",
                "--find-renames",
                "--name-status",
                "-z",
                &base,
                &target,
                "--",
            ],
        )?
    };
    let fields: Vec<&[u8]> = raw.split(|b| *b == 0).filter(|f| !f.is_empty()).collect();
    let mut files = Vec::new();
    let mut i = 0;
    while i + 1 < fields.len() {
        let status = String::from_utf8_lossy(fields[i]).into_owned();
        if status.starts_with('R') || status.starts_with('C') {
            if i + 2 >= fields.len() { return Err("Invalid rename record".into()); }
            files.push(json!({"status":status,"oldPath":String::from_utf8_lossy(fields[i+1]),"path":String::from_utf8_lossy(fields[i+2])}));
            i += 3;
        } else {
            files.push(json!({"status":status,"path":String::from_utf8_lossy(fields[i+1])}));
            i += 2;
        }
    }
    Ok(json!({"base":base,"target":target,"files":files}))
}

pub fn content(repo: &Path, path: &str, base: &str, target: &str) -> Result<Value, String> {
    content_paths(repo, path, path, base, target)
}

pub fn content_paths(repo: &Path, path: &str, base_path: &str, base: &str, target: &str) -> Result<Value, String> {
    let valid = |path: &str| !path.is_empty() && !Path::new(path).is_absolute() && !path.contains(['\\', ':', '\0']) &&
        Path::new(path)
            .components()
            .all(|c| matches!(c, std::path::Component::Normal(_)));
    if !valid(path) || !valid(base_path) {
        return Err("Invalid file path".into());
    }
    let target = commit(repo, target)?;
    let base = if base.is_empty() {
        String::new()
    } else {
        commit(repo, base)?
    };
    let read = |revision: &str, file: &str| {
        let spec = if revision.is_empty() { String::new() } else { format!("{revision}:{file}") };
        super::blob_preview::from_git(repo, &spec)
    };
    Ok(super::blob_preview::pair(read(&base, base_path)?, read(&target, path)?))
}
