use super::{background_command, git, project_files, run};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, io::{Read, Write}, path::{Component, Path, PathBuf}, process::Stdio,
    sync::atomic::{AtomicU64, Ordering}, time::{SystemTime, UNIX_EPOCH}};

const FILE_LIMIT: u64 = 2 * 1024 * 1024;
const PATCH_LIMIT: usize = 4 * 1024 * 1024;
const COUNT_LIMIT: usize = 100;
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Serialize, Deserialize)]
struct FilePatch { path: String, patch: String, whole_only: bool }
#[derive(Serialize, Deserialize)]
struct Shelf { id: String, name: String, created: u64, worktree: String, files: Vec<FilePatch> }
#[derive(Deserialize)]
struct Selection { path: String, hunks: Option<Vec<usize>>, expected: Option<String> }

fn directory(repo: &Path) -> Result<PathBuf, String> {
    let dir = git(repo, &["rev-parse", "--absolute-git-dir"])?;
    Ok(PathBuf::from(dir.trim()).join("branchdesk-shelves"))
}
fn valid_path(path: &str) -> Result<(), String> {
    if path.is_empty() || path.contains(['\\', '\n', '\r', '\0']) ||
        Path::new(path).components().any(|c| match c {
            Component::Normal(n) => n.to_string_lossy().eq_ignore_ascii_case(".git"),
            _ => true,
        }) || project_files::sensitive_path(path) {
        return Err("Invalid or sensitive shelf path".into());
    }
    Ok(())
}
fn file_patch(repo: &Path, path: &str) -> Result<FilePatch, String> {
    valid_path(path)?;
    // Reject links, including links in parent directories, even for deleted files.
    let root = fs::canonicalize(repo).map_err(|e| e.to_string())?;
    let mut current = root.clone();
    for component in Path::new(path).components() {
        current.push(component.as_os_str());
        match fs::symlink_metadata(&current) {
            Ok(meta) if meta.file_type().is_symlink() => return Err("Links cannot be shelved".into()),
            Ok(meta) if meta.is_file() && meta.len() > FILE_LIMIT => return Err("File exceeds 2 MiB".into()),
            Ok(_) => (),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
    }
    let changes = super::changes(repo)?;
    let change = changes.iter().find(|c| c.path == path).ok_or("File is no longer changed")?;
    if change.conflict || change.old.is_some() { return Err("Resolve conflicts or renames before shelving".into()); }
    let untracked = change.index == "?" && change.work == "?";
    if !untracked {
        if let Ok(size) = git(repo, &["cat-file", "-s", &format!("HEAD:{path}")]) {
            if size.trim().parse::<u64>().unwrap_or(u64::MAX) > FILE_LIMIT { return Err("Base file exceeds 2 MiB".into()); }
        }
    }
    let bytes = if untracked {
        let mut command = background_command("git");
        command.arg("-C").arg(repo).args(["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--", "/dev/null", path]);
        let output = command.output().map_err(|e| e.to_string())?;
        if !matches!(output.status.code(), Some(0 | 1)) { return Err(String::from_utf8_lossy(&output.stderr).into_owned()); }
        output.stdout
    } else {
        run(repo, &["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", "HEAD", "--", path])?
    };
    if bytes.len() > PATCH_LIMIT { return Err("Patch exceeds 4 MiB".into()); }
    let patch = String::from_utf8(bytes).map_err(|_| "Only UTF-8 text can be shelved")?;
    if patch.is_empty() || patch.contains("GIT binary patch") || patch.contains("\nBinary files ") ||
        patch.lines().any(|l| l.starts_with("old mode ") || l.starts_with("new mode ") || l.starts_with("new file mode 120000") || l.starts_with("deleted file mode 120000")) {
        return Err("Binary, mode-only and link changes cannot be shelved".into());
    }
    let whole_only = patch.lines().any(|l| l.starts_with("new file mode ") || l.starts_with("deleted file mode "));
    Ok(FilePatch {path:path.into(), patch, whole_only})
}
fn subset(file: &FilePatch, hunks: Option<&Vec<usize>>) -> Result<FilePatch, String> {
    let Some(indices) = hunks else { return Ok(file.clone()); };
    if file.whole_only || indices.is_empty() { return Err("Select the whole file or valid text hunks".into()); }
    let mut header = String::new();
    let mut parts: Vec<String> = Vec::new();
    for line in file.patch.split_inclusive('\n') {
        if line.starts_with("@@ ") { parts.push(String::new()); }
        if let Some(part) = parts.last_mut() { part.push_str(line); } else { header.push_str(line); }
    }
    let mut picked = indices.clone();
    picked.sort_unstable(); picked.dedup();
    if picked.len() != indices.len() || picked.iter().any(|i| *i >= parts.len()) { return Err("Invalid hunk selection".into()); }
    for i in picked { header.push_str(&parts[i]); }
    Ok(FilePatch {path:file.path.clone(),patch:header,whole_only:false})
}
fn selections(v: &Value) -> Result<Vec<Selection>, String> {
    let selected: Vec<Selection> = serde_json::from_value(v["files"].clone()).map_err(|e| e.to_string())?;
    if selected.is_empty() || selected.len() > COUNT_LIMIT { return Err("Select 1–100 files".into()); }
    let mut seen = std::collections::HashSet::new();
    for f in &selected { valid_path(&f.path)?; if !seen.insert(&f.path) { return Err("Duplicate file".into()); } }
    Ok(selected)
}
fn patch_apply(repo: &Path, patch: &str, check: bool) -> Result<(), String> {
    if patch.len() > PATCH_LIMIT { return Err("Combined patch exceeds 4 MiB".into()); }
    let mut command = background_command("git");
    command.arg("-C").arg(repo).args(["apply", "--whitespace=nowarn"]);
    if check { command.arg("--check"); }
    let mut child = command.arg("-").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let write = child.stdin.take().ok_or("Cannot open Git stdin")?.write_all(patch.as_bytes());
    let output = child.wait_with_output().map_err(|e| e.to_string())?;
    if !output.status.success() { return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned()); }
    write.map_err(|e| e.to_string())
}
fn read_shelf(dir: &Path, id: &str) -> Result<Shelf, String> {
    if id.is_empty() || id.len() > 80 || !id.bytes().all(|b| b.is_ascii_digit() || b == b'-') { return Err("Invalid shelf ID".into()); }
    let file = fs::File::open(dir.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take((PATCH_LIMIT * 2 + 65536) as u64).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}
pub fn action(repo: &Path, action: &str, v: Value) -> Result<Value, String> {
    if action == "shelf_preview" {
        let files = selections(&v)?.iter().map(|s| file_patch(repo, &s.path)).collect::<Result<Vec<_>,_>>()?;
        if files.iter().map(|f| f.patch.len()).sum::<usize>() > PATCH_LIMIT { return Err("Combined patch exceeds 4 MiB".into()); }
        return Ok(json!({"files":files}));
    }
    let dir = directory(repo)?;
    if action == "shelf_list" {
        let mut shelves = Vec::new();
        if dir.exists() {
            for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
                let entry = entry.map_err(|e| e.to_string())?;
                let path = entry.path();
                if path.extension().and_then(|s| s.to_str()) != Some("json") { continue; }
                if let Some(id) = path.file_stem().and_then(|s| s.to_str()) {
                    if let Ok(s) = read_shelf(&dir, id) {
                        shelves.push(json!({"id":s.id,"name":s.name,"created":s.created,"worktree":s.worktree,"files":s.files.iter().map(|f| &f.path).collect::<Vec<_>>()}));
                    }
                }
            }
        }
        shelves.sort_by_key(|s| std::cmp::Reverse(s["created"].as_u64().unwrap_or(0)));
        return Ok(json!(shelves));
    }
    if action == "shelf_save" {
        let name = v["name"].as_str().unwrap_or("").trim();
        if name.is_empty() || name.len() > 120 || name.chars().any(char::is_control) { return Err("Enter a name of at most 120 bytes".into()); }
        let mut files = Vec::new();
        for s in selections(&v)? {
            let f = file_patch(repo, &s.path)?;
            if s.expected.as_deref() != Some(&f.patch) { return Err("Changes moved. Preview the shelf again.".into()); }
            files.push(subset(&f, s.hunks.as_ref())?);
        }
        if files.iter().map(|f| f.patch.len()).sum::<usize>() > PATCH_LIMIT { return Err("Combined patch exceeds 4 MiB".into()); }
        let created = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_millis() as u64;
        let id = format!("{created}-{}-{}", std::process::id(), SEQUENCE.fetch_add(1, Ordering::Relaxed));
        let shelf = Shelf {id:id.clone(),name:name.into(),created,worktree:repo.to_string_lossy().into_owned(),files};
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?; }
        let mut options = fs::OpenOptions::new(); options.write(true).create_new(true);
        #[cfg(unix)] { use std::os::unix::fs::OpenOptionsExt; options.mode(0o600); }
        let mut file = options.open(dir.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
        file.write_all(&serde_json::to_vec(&shelf).map_err(|e| e.to_string())?).and_then(|_| file.sync_all()).map_err(|e| e.to_string())?;
        return Ok(json!({"id":id}));
    }
    let id = v["id"].as_str().ok_or("Missing shelf ID")?;
    let shelf = read_shelf(&dir, id)?;
    if action == "shelf_read" { return serde_json::to_value(shelf).map_err(|e| e.to_string()); }
    let mut patch = String::new();
    for s in selections(&v)? {
        let f = shelf.files.iter().find(|f| f.path == s.path).ok_or("File missing from shelf")?;
        patch.push_str(&subset(f, s.hunks.as_ref())?.patch);
    }
    let check = patch_apply(repo, &patch, true);
    if action == "shelf_restore_preview" { return Ok(json!({"patch":patch,"error":check.err()})); }
    if action != "shelf_restore" || v["confirmed"] != true { return Err("Confirm restoration first".into()); }
    check?;
    patch_apply(repo, &patch, false)?;
    // The shelf is retained even after successful or partial restoration.
    Ok(json!(true))
}
