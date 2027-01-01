use crate::{blob_preview::{self, Preview}, project_files, read_cancel, run};
use regex::RegexBuilder;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::Path};

const FILE_LIMIT: usize = 30_000;
const RESULT_LIMIT: usize = 200;
const BYTE_LIMIT: u64 = 32 * 1024 * 1024;
const FILE_BYTES: u64 = 1024 * 1024;

#[derive(Deserialize)]
struct Options {
    regex: bool,
    filter: String,
}

pub fn search(repo: &Path, text: &str, options: &str) -> Result<Value, String> {
    let options: Options = serde_json::from_str(options).map_err(|e| e.to_string())?;
    if text.is_empty() || text.len() > 1024 || options.filter.len() > 256 {
        return Err("Invalid search text or path filter".into());
    }
    let pattern = if options.regex { text.to_owned() } else { regex::escape(text) };
    let matcher = RegexBuilder::new(&pattern).case_insensitive(true).size_limit(1024 * 1024)
        .dfa_size_limit(1024 * 1024).build().map_err(|error| error.to_string())?;
    let raw = run(repo, &["ls-files", "-z", "--cached", "--others", "--exclude-standard"])?;
    let exclusions = run(repo, &["ls-files", "-z", "--cached", "--ignored", "--exclude-standard"])?;
    let ignored: HashSet<_> = exclusions.split(|byte| *byte == 0).collect();
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    let mut bytes = 0;
    let mut limited = false;
    let filter = options.filter.trim().replace('\\', "/").to_lowercase();
    for (index, record) in raw.split(|byte| *byte == 0).filter(|record| !record.is_empty()).enumerate() {
        read_cancel::check()?;
        if index >= FILE_LIMIT || bytes >= BYTE_LIMIT || entries.len() >= RESULT_LIMIT {
            limited = true;
            break;
        }
        if ignored.contains(record) || !seen.insert(record) { continue; }
        let Ok(path) = std::str::from_utf8(record) else { continue; };
        let lower = path.to_lowercase();
        let matches_path = if filter.starts_with('.') && !filter.contains('/') {
            lower.ends_with(&filter)
        } else {
            lower.contains(&filter)
        };
        if !matches_path || project_files::authorize(path, false, false).is_err() { continue; }
        let Ok(file) = project_files::checked_path(repo, path) else { continue; };
        let Ok(metadata) = fs::symlink_metadata(&file) else { continue; };
        if !metadata.is_file() || metadata.len() > FILE_BYTES { continue; }
        if bytes + metadata.len() > BYTE_LIMIT { limited = true; break; }
        bytes += metadata.len();
        let Ok(Preview::Text(contents)) = blob_preview::from_file(&file) else { continue; };
        for (line, value) in contents.lines().enumerate() {
            if line % 256 == 0 { read_cancel::check()?; }
            if let Some(found) = matcher.find(value) {
                let column = value[..found.start()].encode_utf16().count() + 1;
                let mut start = found.start().saturating_sub(70);
                while !value.is_char_boundary(start) { start += 1; }
                let snippet: String = value[start..].chars().take(220).collect();
                entries.push(json!({"path":path,"line":line+1,"column":column,"snippet":snippet}));
                if entries.len() >= RESULT_LIMIT { limited = true; break; }
            }
        }
    }
    Ok(json!({"entries":entries,"limited":limited}))
}
