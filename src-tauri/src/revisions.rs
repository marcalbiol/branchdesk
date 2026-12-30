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
                "--no-renames",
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
                "--no-renames",
                "--name-status",
                "-z",
                &base,
                &target,
                "--",
            ],
        )?
    };
    let fields: Vec<&[u8]> = raw.split(|b| *b == 0).filter(|f| !f.is_empty()).collect();
    let files: Vec<Value> = fields.chunks_exact(2).map(|p| {
        json!({"status":String::from_utf8_lossy(p[0]),"path":String::from_utf8_lossy(p[1])})
    }).collect();
    Ok(json!({"base":base,"target":target,"files":files}))
}

pub fn content(repo: &Path, path: &str, base: &str, target: &str) -> Result<Value, String> {
    if path.is_empty()
        || Path::new(path).is_absolute()
        || Path::new(path)
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return Err("Invalid file path".into());
    }
    let target = commit(repo, target)?;
    let base = if base.is_empty() {
        String::new()
    } else {
        commit(repo, base)?
    };
    let read = |revision: &str| -> Result<Option<String>, String> {
        if revision.is_empty() {
            return Ok(Some(String::new()));
        }
        let spec = format!("{revision}:{path}");
        let bytes = match run(repo, &["show", &spec]) {
            Ok(bytes) => bytes,
            Err(_) => return Ok(Some(String::new())), // Added or deleted path.
        };
        if bytes.contains(&0) {
            return Ok(None);
        }
        Ok(String::from_utf8(bytes).ok())
    };
    let original = read(&base)?;
    let modified = read(&target)?;
    Ok(
        json!({"original":original,"modified":modified,"binary":original.is_none() || modified.is_none()}),
    )
}
