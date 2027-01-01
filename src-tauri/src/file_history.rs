use crate::{blob_preview::{self, Preview}, project_files, revisions, run};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::{Component, Path};

const PAGE: usize = 40;
const LIMIT: usize = 800;

#[derive(Deserialize)]
struct PageRequest {
    anchor: Option<String>,
    offset: usize,
}

fn validate_path(path: &str) -> Result<(), String> {
    if path.is_empty() || path.contains('\0') || Path::new(path).components().any(|component|
        !matches!(component, Component::Normal(name) if !name.eq_ignore_ascii_case(".git"))) {
        return Err("Invalid repository file path".into());
    }
    project_files::authorize(path, false, false)
}

pub fn page(repo: &Path, path: &str, query: &str) -> Result<Value, String> {
    validate_path(path)?;
    let query: PageRequest = serde_json::from_str(query).map_err(|e| e.to_string())?;
    if query.offset >= LIMIT || query.offset % PAGE != 0 { return Err("Invalid file history offset".into()); }
    let anchor = revisions::commit(repo, query.anchor.as_deref().unwrap_or("HEAD"))?;
    let raw = run(repo, &["--literal-pathspecs", "log", "--follow", "-M", "--no-color", "--no-ext-diff",
        "--format=%x00%H%x00%P%x00%an%x00%aI%x00%s", "--name-status", "-z",
        &format!("--max-count={}", query.offset + PAGE + 1), &anchor, "--", path])?;
    let fields = String::from_utf8_lossy(&raw);
    let mut fields = fields.split('\0').peekable();
    let mut all = Vec::new();
    let mut current_path = path.to_owned();
    while fields.next().is_some() && fields.peek().is_some_and(|field| !field.is_empty()) {
        let hash = fields.next().ok_or("Missing commit hash")?;
        let parents = fields.next().ok_or("Missing parents")?;
        let author = fields.next().ok_or("Missing author")?;
        let date = fields.next().ok_or("Missing date")?;
        let subject = fields.next().ok_or("Missing subject")?;
        let mut previous_path = current_path.clone();
        let mut status = "";
        while let Some(field) = fields.peek().filter(|field| !field.is_empty()) {
            let change = field.trim_start_matches('\n');
            fields.next();
            let first = fields.next().ok_or("Missing change path")?;
            if change.starts_with(['R','C']) {
                let second = fields.next().ok_or("Missing rename path")?;
                if second == current_path {
                    status = change;
                    previous_path = first.to_owned();
                }
            } else if first == current_path {
                status = change;
            }
        }
        all.push(json!({"hash":hash,"parents":parents.split_whitespace().collect::<Vec<_>>(),
            "author":author,"date":date,"subject":subject,"path":current_path,"previousPath":previous_path,"status":status}));
        current_path = previous_path;
    }
    let next = query.offset + PAGE;
    let more = all.len() > next;
    Ok(json!({"entries":all.into_iter().skip(query.offset).take(PAGE).collect::<Vec<_>>(),
        "anchor":anchor,"next":next,"more":more&&next<LIMIT,"limited":more&&next>=LIMIT}))
}

#[derive(Deserialize)]
struct Revision {
    hash: String,
    path: String,
}

#[derive(Deserialize)]
struct Comparison {
    selected: Revision,
    base: Option<Revision>,
    local: bool,
}

fn blob(repo: &Path, revision: Revision) -> Result<(Preview, bool), String> {
    validate_path(&revision.path)?;
    let hash = revisions::commit(repo, &revision.hash)?;
    let entry = run(repo, &["--literal-pathspecs", "ls-tree", "-z", &hash, "--", &revision.path])?;
    if entry.is_empty() { return Ok((Preview::Text(String::new()), true)); }
    if !entry.starts_with(b"100644 blob ") && !entry.starts_with(b"100755 blob ") {
        return Err("This revision is not a regular file".into());
    }
    Ok((blob_preview::from_git(repo, &format!("{hash}:{}", revision.path))?, false))
}

pub fn content(repo: &Path, path: &str, query: &str) -> Result<Value, String> {
    validate_path(path)?;
    let query: Comparison = serde_json::from_str(query).map_err(|e| e.to_string())?;
    let (selected, selected_missing) = blob(repo, query.selected)?;
    let (original, modified, other_missing) = if query.local {
        let (local, missing) = match std::fs::symlink_metadata(repo.join(path)) {
            Ok(metadata) if metadata.is_file() => (blob_preview::from_file(&project_files::checked_path(repo,path)?)?, false),
            Ok(_) => return Err("The working tree path is not a regular file".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => (Preview::Text(String::new()), true),
            Err(error) => return Err(error.to_string()),
        };
        (selected, local, missing)
    } else {
        let (base, missing) = match query.base {
            Some(revision) => blob(repo, revision)?,
            None => (Preview::Text(String::new()), false),
        };
        (base, selected, missing)
    };
    let mut result = blob_preview::pair(original, modified);
    result["selectedMissing"] = json!(selected_missing);
    result["otherMissing"] = json!(other_missing);
    Ok(result)
}
