use super::git;
use serde_json::{json, Value};
use std::{fs::File, io::Read, path::Path};

pub const MAX_PREVIEW_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_PREVIEW_LINES: usize = 64_000;

pub fn exceeds_line_limit(preview: &Preview) -> bool {
    match preview {
        Preview::Text(text) => text.split('\n').take(MAX_PREVIEW_LINES + 1).count() > MAX_PREVIEW_LINES,
        _ => false,
    }
}

pub enum Preview {
    Text(String),
    Binary,
    TooLarge,
}

fn decode(bytes: Vec<u8>) -> Preview {
    if bytes.len() > MAX_PREVIEW_BYTES {
        return Preview::TooLarge;
    }
    if bytes.contains(&0) {
        return Preview::Binary;
    }
    String::from_utf8(bytes)
        .map(Preview::Text)
        .unwrap_or(Preview::Binary)
}

pub fn from_git(repo: &Path, spec: &str) -> Result<Preview, String> {
    if spec.is_empty() {
        return Ok(Preview::Text(String::new()));
    }
    // Resolve once so an index change cannot replace the checked object.
    let oid = match git(repo, &["rev-parse", "--verify", "--end-of-options", spec]) {
        Ok(oid) => oid.trim().to_owned(),
        Err(_) => return Ok(Preview::Text(String::new())),
    };
    if !matches!(oid.len(), 40 | 64) || !oid.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid object identifier".into());
    }
    let size: usize = git(repo, &["cat-file", "-s", &oid])?
        .trim()
        .parse()
        .map_err(|_| "Invalid object size")?;
    if size > MAX_PREVIEW_BYTES {
        return Ok(Preview::TooLarge);
    }
    Ok(decode(super::run(repo, &["cat-file", "blob", &oid])?))
}

pub fn from_file(path: &Path) -> Result<Preview, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    if file.metadata().map_err(|e| e.to_string())?.len() > MAX_PREVIEW_BYTES as u64 {
        return Ok(Preview::TooLarge);
    }
    let mut bytes = Vec::new();
    file.take((MAX_PREVIEW_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    Ok(decode(bytes))
}

pub fn pair(original: Preview, modified: Preview) -> Value {
    let too_large = matches!(original, Preview::TooLarge) || matches!(modified, Preview::TooLarge);
    let binary = matches!(original, Preview::Binary) || matches!(modified, Preview::Binary);
    if too_large || binary {
        return json!({"original":"", "modified":"", "tooLarge":too_large, "binary":binary});
    }
    let text = |p| match p {
        Preview::Text(s) => s,
        _ => unreachable!(),
    };
    json!({"original":text(original), "modified":text(modified), "binary":false})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_limit_counts_trailing_newlines() {
        let at_limit = "x\n".repeat(MAX_PREVIEW_LINES - 1) + "x";
        assert!(!exceeds_line_limit(&Preview::Text(at_limit.clone())));
        assert!(exceeds_line_limit(&Preview::Text(at_limit + "\n")));
        assert!(!exceeds_line_limit(&Preview::Binary));
    }
}
