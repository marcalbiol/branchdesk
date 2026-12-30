use super::blob_preview::{self, Preview};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

const MAX_ENTRIES: usize = 2000;

fn checked_path(repo: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = Path::new(relative);
    if path.is_absolute()
        || path.components().any(|c| match c {
            Component::Normal(name) => name.to_string_lossy().eq_ignore_ascii_case(".git"),
            _ => true,
        })
    {
        return Err("Invalid project path".into());
    }
    let root = fs::canonicalize(repo).map_err(|e| e.to_string())?;
    let expected = root.join(path);
    let resolved = fs::canonicalize(&expected).map_err(|e| e.to_string())?;
    if resolved != expected || !resolved.starts_with(&root) {
        return Err("Links outside the project tree are unavailable".into());
    }
    Ok(resolved)
}

pub fn list(repo: &Path, relative: &str) -> Result<Value, String> {
    let directory = checked_path(repo, relative)?;
    let mut entries = Vec::new();
    let mut truncated = false;
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.eq_ignore_ascii_case(".git") {
            continue;
        }
        if entries.len() == MAX_ENTRIES {
            truncated = true;
            break;
        }
        let ty = entry.file_type().map_err(|e| e.to_string())?;
        let kind = if ty.is_symlink() {
            "link"
        } else if ty.is_dir() {
            "directory"
        } else if ty.is_file() {
            "file"
        } else {
            "other"
        };
        let path = if relative.is_empty() {
            name.clone()
        } else {
            format!("{relative}/{name}")
        };
        entries.push(json!({"name":name,"path":path,"kind":kind}));
    }
    entries.sort_by(|a, b| {
        let dir = |v: &Value| v["kind"] != "directory";
        dir(a)
            .cmp(&dir(b))
            .then_with(|| {
                a["name"]
                    .as_str()
                    .unwrap_or("")
                    .to_lowercase()
                    .cmp(&b["name"].as_str().unwrap_or("").to_lowercase())
            })
            .then_with(|| a["name"].as_str().cmp(&b["name"].as_str()))
    });
    Ok(json!({"entries":entries,"truncated":truncated}))
}

pub fn preview(repo: &Path, relative: &str) -> Result<Value, String> {
    let path = checked_path(repo, relative)?;
    if !path.is_file() {
        return Err("Not a project file".into());
    }
    Ok(blob_preview::pair(
        Preview::Text(String::new()),
        blob_preview::from_file(&path)?,
    ))
}

static TEMP_ID: AtomicU64 = AtomicU64::new(0);

pub fn save(repo: &Path, relative: &str, payload: &str) -> Result<Value, String> {
    let data: Value = serde_json::from_str(payload).map_err(|_| "Invalid save request")?;
    let original = data["original"]
        .as_str()
        .ok_or("Missing original content")?;
    let text = data["text"].as_str().ok_or("Missing file content")?;
    if original.len() > blob_preview::MAX_PREVIEW_BYTES
        || text.len() > blob_preview::MAX_PREVIEW_BYTES
        || original.contains('\0')
        || text.contains('\0')
    {
        return Err("File exceeds the text editing limit".into());
    }
    let path = checked_path(repo, relative)?;
    if !path.is_file() {
        return Err("Not a project file".into());
    }
    // Conflicted files use the dedicated merge editor.
    let literal = format!(":(literal){relative}");
    if !super::run(repo, &["ls-files", "--unmerged", "-z", "--", &literal])?.is_empty() {
        return Err("Resolve this file's Git conflict before editing it".into());
    }
    let verify = || -> Result<(), String> {
        if checked_path(repo, relative)? != path {
            return Err("File path changed".into());
        }
        match blob_preview::from_file(&path)? {
            Preview::Text(current) if current == original => Ok(()),
            _ => Err("File changed on disk. Reload it before saving.".into()),
        }
    };
    verify()?;
    let parent = path.parent().ok_or("Invalid project path")?;
    let temporary = parent.join(format!(
        ".branchdesk-save-{}-{}",
        std::process::id(),
        TEMP_ID.fetch_add(1, Ordering::Relaxed)
    ));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|e| e.to_string())?;
    let result = (|| -> Result<(), String> {
        file.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        fs::set_permissions(
            &temporary,
            fs::metadata(&path)
                .map_err(|e| e.to_string())?
                .permissions(),
        )
        .map_err(|e| e.to_string())?;
        drop(file);
        verify()?;
        fs::rename(&temporary, &path).map_err(|e| e.to_string())?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map(|_| json!(true))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn saves_only_unchanged_project_text() {
        let id = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("branchdesk-save-{}-{id}", std::process::id()));
        fs::create_dir(&root).unwrap();
        super::super::git(&root, &["init"]).unwrap();
        fs::write(root.join("file.txt"), "old\r\n").unwrap();
        let payload =
            |original: &str, text: &str| json!({"original":original,"text":text}).to_string();
        save(&root, "file.txt", &payload("old\r\n", "new\r\n")).unwrap();
        assert_eq!(fs::read(root.join("file.txt")).unwrap(), b"new\r\n");
        assert!(save(&root, "file.txt", &payload("old\r\n", "lost")).is_err());
        assert!(save(&root, "../file.txt", &payload("", "lost")).is_err());
        assert!(save(&root, ".git/config", &payload("", "lost")).is_err());
        assert!(save(&root, "file.txt", &payload("new\r\n", "\0")).is_err());
        assert_eq!(fs::read(root.join("file.txt")).unwrap(), b"new\r\n");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn lists_and_previews_only_project_files() {
        let id = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("branchdesk-files-{}-{id}", std::process::id()));
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir(root.join(".git")).unwrap();
        fs::write(root.join("src/example.txt"), "hello\n").unwrap();
        fs::write(root.join("binary.dat"), [0, 1, 2]).unwrap();
        fs::write(
            root.join("large.txt"),
            vec![b'x'; blob_preview::MAX_PREVIEW_BYTES + 1],
        )
        .unwrap();
        let listing = list(&root, "").unwrap();
        assert_eq!(listing["entries"].as_array().unwrap().len(), 3);
        assert_eq!(listing["entries"][0]["kind"], "directory");
        assert_eq!(
            preview(&root, "src/example.txt").unwrap()["modified"],
            "hello\n"
        );
        assert_eq!(preview(&root, "binary.dat").unwrap()["binary"], true);
        assert_eq!(preview(&root, "large.txt").unwrap()["tooLarge"], true);
        assert!(list(&root, "../").is_err());
        assert!(preview(&root, ".git/config").is_err());
        assert!(preview(&root, root.to_str().unwrap()).is_err());
        assert!(preview(&root, "src").is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(std::env::temp_dir(), root.join("outside")).unwrap();
            assert!(list(&root, "outside").is_err());
        }
        fs::remove_dir_all(root).unwrap();
    }
}
