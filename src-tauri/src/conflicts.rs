use super::{git, run};
use serde_json::{json, Value};
use std::{
    fs,
    hash::{Hash, Hasher},
    path::{Component, Path},
};

fn safe_path(repo: &Path, path: &str) -> Result<std::path::PathBuf, String> {
    let relative = Path::new(path);
    if path.is_empty()
        || relative.is_absolute()
        || relative
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
    {
        return Err("Invalid conflict path".into());
    }
    let file = repo.join(relative);
    let parent = file.parent().ok_or("Missing parent")?;
    let root = fs::canonicalize(repo).map_err(|e| e.to_string())?;
    if !fs::canonicalize(parent)
        .map_err(|e| e.to_string())?
        .starts_with(root)
    {
        return Err("Conflict path outside repository".into());
    }
    if fs::symlink_metadata(&file).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err("Symbolic link conflicts require external resolution".into());
    }
    Ok(file)
}

struct Snapshot {
    stages: [Option<(String, String)>; 3],
    current: Option<Vec<u8>>,
    token: String,
}
fn snapshot(repo: &Path, path: &str) -> Result<Snapshot, String> {
    let file = safe_path(repo, path)?;
    let raw = run(
        repo,
        &["--literal-pathspecs", "ls-files", "-u", "-z", "--", path],
    )?;
    if raw.is_empty() {
        return Err("File is no longer in conflict".into());
    }
    let mut stages: [Option<(String, String)>; 3] = [None, None, None];
    for item in raw.split(|b| *b == 0).filter(|s| !s.is_empty()) {
        let header = std::str::from_utf8(item)
            .map_err(|_| "Invalid index entry")?
            .split_once('\t')
            .ok_or("Invalid index entry")?
            .0;
        let fields: Vec<&str> = header.split_whitespace().collect();
        if fields.len() != 3 {
            return Err("Invalid index entry".into());
        }
        let stage: usize = fields[2].parse().map_err(|_| "Invalid stage")?;
        if !(1..=3).contains(&stage) {
            return Err("Invalid stage".into());
        }
        stages[stage - 1] = Some((fields[0].into(), fields[1].into()));
    }
    let current = match fs::read(&file) {
        Ok(b) => Some(b),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    let mut h = std::collections::hash_map::DefaultHasher::new();
    raw.hash(&mut h);
    current.hash(&mut h);
    Ok(Snapshot {
        stages,
        current,
        token: format!("{:016x}", h.finish()),
    })
}
fn regular(s: &Snapshot) -> bool {
    s.stages
        .iter()
        .flatten()
        .all(|(mode, _)| mode == "100644" || mode == "100755")
}
fn blob(repo: &Path, stage: &Option<(String, String)>) -> Result<Option<Vec<u8>>, String> {
    stage
        .as_ref()
        .map(|(_, hash)| run(repo, &["cat-file", "blob", hash]))
        .transpose()
}
fn as_text(bytes: &Option<Vec<u8>>) -> Option<String> {
    bytes.as_ref().and_then(|b| {
        if b.contains(&0) {
            None
        } else {
            String::from_utf8(b.clone()).ok()
        }
    })
}
pub fn inspect(repo: &Path, path: &str) -> Result<Value, String> {
    let s = snapshot(repo, path)?;
    let base = blob(repo, &s.stages[0])?;
    let ours = blob(repo, &s.stages[1])?;
    let theirs = blob(repo, &s.stages[2])?;
    let binary = [&base, &ours, &theirs, &s.current]
        .iter()
        .any(|b| b.is_some() && as_text(b).is_none());
    let kind = if !regular(&s) {
        "unsupported"
    } else if binary {
        "binary"
    } else if ours.is_none() || theirs.is_none() {
        "modify-delete"
    } else if base.is_none() {
        "add-add"
    } else {
        "text"
    };
    Ok(
        json!({"base":as_text(&base),"ours":as_text(&ours),"theirs":as_text(&theirs),
        "current":as_text(&s.current).unwrap_or_default(),"snapshot":s.token,"kind":kind,
        "hasOurs":ours.is_some(),"hasTheirs":theirs.is_some()}),
    )
}
pub fn resolve(repo: &Path, path: &str, payload: Value) -> Result<Value, String> {
    let s = snapshot(repo, path)?;
    if !regular(&s) {
        return Err("Resolve symbolic links or submodules externally".into());
    }
    if let Some(expected) = payload["snapshot"].as_str() {
        if expected != s.token {
            return Err("File or index changed externally. Reopen the merge editor.".into());
        }
    } else {
        // Compatibility with text-only callers.
        if payload["expected"].as_str() != as_text(&s.current).as_deref() {
            return Err("File changed externally. Reopen the merge editor.".into());
        }
    }
    let file = safe_path(repo, path)?;
    if let Some(choice) = payload["choice"].as_str() {
        let stage = match choice {
            "ours" => Some(1),
            "theirs" => Some(2),
            "delete" => None,
            _ => return Err("Invalid resolution".into()),
        };
        let content = match stage {
            Some(i) => blob(repo, &s.stages[i])?,
            None => None,
        };
        match content {
            Some(bytes) => fs::write(&file, bytes).map_err(|e| e.to_string())?,
            None => {
                if file.exists() {
                    fs::remove_file(&file).map_err(|e| e.to_string())?;
                }
            }
        }
    } else {
        let result = payload["result"].as_str().ok_or("Missing result")?;
        fs::write(&file, result).map_err(|e| e.to_string())?;
    }
    git(repo, &["--literal-pathspecs", "add", "-A", "--", path])?;
    if let Some(choice) = payload["choice"].as_str() {
        let stage = match choice {
            "ours" => Some(1),
            "theirs" => Some(2),
            _ => None,
        };
        if let Some((mode, _)) = stage.and_then(|i| s.stages[i].as_ref()) {
            let chmod = if mode == "100755" {
                "--chmod=+x"
            } else {
                "--chmod=-x"
            };
            git(
                repo,
                &["--literal-pathspecs", "update-index", chmod, "--", path],
            )?;
        }
    }
    Ok(json!(true))
}
