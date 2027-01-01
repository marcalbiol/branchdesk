use super::blob_preview::{self, Preview};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Component, Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

const MAX_ENTRIES: usize = 2000;
const SEARCH_VISIT_LIMIT: usize = 30_000;
const SEARCH_RESULT_LIMIT: usize = 100;

// Search names on demand. Never read file contents or follow links.
pub fn search(repo: &Path, query: &str, show_hidden: bool) -> Result<Value, String> {
    let query = query.trim().to_lowercase();
    if query.is_empty() || query.len() > 200 {
        return Ok(json!({"entries":[],"limited":false}));
    }
    let root = checked_path(repo, "")?;
    let mut directories = vec![String::new()];
    let mut matches = Vec::new();
    let mut visited = 0;
    let mut limited = false;
    while let Some(relative) = directories.pop() {
        let directory = if relative.is_empty() {
            root.clone()
        } else {
            match checked_path(repo, &relative) {
                Ok(path) => path,
                Err(_) => continue,
            }
        };
        let entries = match fs::read_dir(directory) {
            Ok(entries) => entries,
            Err(_) if !relative.is_empty() => continue,
            Err(e) => return Err(e.to_string()),
        };
        for entry in entries {
            if visited >= SEARCH_VISIT_LIMIT {
                limited = true;
                break;
            }
            visited += 1;
            let Ok(entry) = entry else { continue };
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.eq_ignore_ascii_case(".git") {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_symlink() {
                continue;
            }
            let path = if relative.is_empty() {
                name.clone()
            } else {
                format!("{relative}/{name}")
            };
            if kind.is_dir() {
                if (show_hidden || !hidden_path(&path)) && path.split('/').count() < 32 {
                    directories.push(path);
                }
            } else if kind.is_file() {
                let lower = path.to_lowercase();
                if lower.contains(&query) {
                    let lower_name = name.to_lowercase();
                    let score = if lower_name == query {
                        0
                    } else if lower_name.starts_with(&query) {
                        1
                    } else if lower_name.contains(&query) {
                        2
                    } else {
                        3
                    };
                    matches.push((score, path.clone(), name, sensitive_path(&path)));
                }
            }
        }
        if limited {
            break;
        }
    }
    matches.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
            .then_with(|| a.1.cmp(&b.1))
    });
    if matches.len() > SEARCH_RESULT_LIMIT {
        limited = true;
    }
    let entries: Vec<_> = matches
        .into_iter()
        .take(SEARCH_RESULT_LIMIT)
        .map(|(_, path, name, sensitive)| json!({"path":path,"name":name,"sensitive":sensitive}))
        .collect();
    Ok(json!({"entries":entries,"limited":limited}))
}

fn hidden_path(relative: &str) -> bool {
    relative.split(['/', '\\']).any(|part| {
        matches!(
            part.to_ascii_lowercase().as_str(),
            "node_modules" | "dist" | "target" | "build" | ".next" | ".cache" | "coverage"
        )
    })
}

pub(crate) fn sensitive_path(relative: &str) -> bool {
    let parts: Vec<_> = relative.split(['/', '\\']).collect();
    if parts
        .iter()
        .any(|p| p.eq_ignore_ascii_case(".ssh") || p.eq_ignore_ascii_case(".gnupg"))
    {
        return true;
    }
    let name = parts.last().unwrap_or(&"").to_ascii_lowercase();
    if name.ends_with(".example") || name.ends_with(".sample") || name.ends_with(".template") {
        return false;
    }
    name == ".env"
        || name.starts_with(".env.")
        || matches!(
            name.as_str(),
            "id_rsa"
                | "id_ed25519"
                | "id_ecdsa"
                | "id_dsa"
                | ".npmrc"
                | ".pypirc"
                | "credentials.json"
        )
        || [".pem", ".key", ".p12", ".pfx", ".kdbx"]
            .iter()
            .any(|ext| name.ends_with(ext))
}

pub(crate) fn authorize(relative: &str, show_hidden: bool, confirmed: bool) -> Result<(), String> {
    if hidden_path(relative) && !show_hidden {
        return Err("This folder is hidden. Enable hidden folders to access it.".into());
    }
    if sensitive_path(relative) && !confirmed {
        return Err("Sensitive file. Explicit confirmation is required.".into());
    }
    Ok(())
}

pub(crate) fn checked_path(repo: &Path, relative: &str) -> Result<PathBuf, String> {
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

#[cfg(test)]
fn list(repo: &Path, relative: &str) -> Result<Value, String> {
    list_with_options(repo, relative, false)
}

pub fn list_with_options(repo: &Path, relative: &str, show_hidden: bool) -> Result<Value, String> {
    if hidden_path(relative) && !show_hidden {
        return Err("This folder is hidden. Enable hidden folders to access it.".into());
    }
    let directory = checked_path(repo, relative)?;
    let mut entries = Vec::new();
    let mut truncated = false;
    let mut hidden_count = 0;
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
        if kind == "directory" && hidden_path(&path) && !show_hidden {
            hidden_count += 1;
            continue;
        }
        entries
            .push(json!({"name":name,"path":path,"kind":kind,"sensitive":sensitive_path(&path)}));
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
    Ok(json!({"entries":entries,"truncated":truncated,"hiddenCount":hidden_count}))
}

#[cfg(test)]
fn preview(repo: &Path, relative: &str) -> Result<Value, String> {
    preview_with_options(repo, relative, false, false)
}

pub fn preview_with_options(
    repo: &Path,
    relative: &str,
    show_hidden: bool,
    confirmed: bool,
) -> Result<Value, String> {
    authorize(relative, show_hidden, confirmed)?;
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
    authorize(
        relative,
        data["showHidden"].as_bool().unwrap_or(false),
        data["sensitiveConfirmed"].as_bool().unwrap_or(false),
    )?;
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
    fn protects_sensitive_files_and_heavy_directories() {
        let id = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("branchdesk-policy-{}-{id}", std::process::id()));
        fs::create_dir_all(root.join("node_modules")).unwrap();
        super::super::git(&root, &["init"]).unwrap();
        fs::write(root.join(".env"), "SECRET=fixture").unwrap();
        fs::write(root.join(".env.example"), "SECRET=").unwrap();
        fs::write(root.join("node_modules/file.txt"), "fixture").unwrap();
        let listing = list(&root, "").unwrap();
        assert_eq!(listing["hiddenCount"], 1);
        assert!(!listing["entries"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["name"] == "node_modules"));
        assert!(list(&root, "node_modules").is_err());
        assert!(list_with_options(&root, "node_modules", true).is_ok());
        assert!(preview(&root, ".env").is_err());
        assert!(preview_with_options(&root, ".env", false, true).is_ok());
        assert!(preview(&root, ".env.example").is_ok());
        assert!(preview(&root, "node_modules/file.txt").is_err());
        assert!(preview_with_options(&root, "node_modules/file.txt", true, false).is_ok());
        assert!(save(
            &root,
            ".env",
            &json!({"original":"SECRET=fixture","text":"changed"}).to_string()
        )
        .is_err());
        assert!(sensitive_path(".ssh/config"));
        assert!(sensitive_path("keys/PRIVATE.PEM"));
        assert!(!sensitive_path("docs/key.pem.example"));
        let env_results = search(&root, ".env", false).unwrap();
        let entries = env_results["entries"].as_array().unwrap();
        assert!(entries
            .iter()
            .any(|e| e["path"] == ".env" && e["sensitive"] == true));
        assert!(entries
            .iter()
            .any(|e| e["path"] == ".env.example" && e["sensitive"] == false));
        assert_eq!(
            search(&root, "fixture", true).unwrap()["entries"],
            json!([])
        );
        assert_eq!(
            search(&root, "file.txt", false).unwrap()["entries"],
            json!([])
        );
        assert_eq!(
            search(&root, "file.txt", true).unwrap()["entries"][0]["path"],
            "node_modules/file.txt"
        );
        assert_eq!(search(&root, "", false).unwrap()["entries"], json!([]));
        fs::remove_dir_all(root).unwrap();
    }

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
