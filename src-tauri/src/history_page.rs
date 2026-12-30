use super::git;
use serde_json::{json, Value};
use std::path::Path;

pub fn read(repo: &Path, offset: &str) -> Result<Value, String> {
    let offset: usize = offset.parse().map_err(|_| "Invalid history offset")?;
    if offset > 1_000_000 {
        return Err("History offset exceeds limit".into());
    }
    let skip = format!("--skip={offset}");
    let output = git(
        repo,
        &[
            "log",
            "--all",
            "--topo-order",
            "-100",
            &skip,
            "--date=iso-strict",
            "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1e",
        ],
    )?;
    let entries: Vec<Value> = output
        .split('\x1e')
        .filter_map(|row| {
            let fields: Vec<&str> = row.trim_start_matches(['\n', '\r']).split('\x1f').collect();
            if fields.len() == 5 {
                Some(
                    json!({"hash": fields[0], "parents": fields[1], "author": fields[2],
                "date": fields[3], "subject": fields[4]}),
                )
            } else {
                None
            }
        })
        .collect();
    Ok(json!(entries))
}
