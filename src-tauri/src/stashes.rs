use super::git;
use serde_json::{json, Value};
use std::path::Path;

pub fn list(repo: &Path) -> Result<Value, String> {
    let raw = git(repo, &["stash", "list", "--format=%gd%x1f%H%x1f%gs%x1e"])?;
    let entries: Vec<Value> = raw
        .split('\x1e')
        .filter_map(|row| {
            let fields: Vec<&str> = row.trim_start_matches(['\n', '\r']).split('\x1f').collect();
            if fields.len() == 3 {
                Some(json!({"reference":fields[0],"hash":fields[1],"message":fields[2]}))
            } else {
                None
            }
        })
        .collect();
    Ok(json!(entries))
}
fn verified(repo: &Path, payload: &Value) -> Result<(String, String), String> {
    let reference = payload["reference"]
        .as_str()
        .ok_or("Missing stash reference")?;
    let hash = payload["hash"].as_str().ok_or("Missing stash hash")?;
    let entries = list(repo)?;
    if !entries
        .as_array()
        .unwrap()
        .iter()
        .any(|e| e["reference"] == reference && e["hash"] == hash)
    {
        return Err("Stash list changed. Refresh and try again.".into());
    }
    Ok((reference.to_string(), hash.to_string()))
}
pub fn action(repo: &Path, action: &str, payload: Value) -> Result<Value, String> {
    if action == "stash_create" {
        let message = payload["message"].as_str().unwrap_or("");
        let mut args = vec!["stash", "push"];
        if payload["untracked"].as_bool().unwrap_or(false) {
            args.push("--include-untracked");
        }
        if !message.is_empty() {
            args.extend(["-m", message]);
        }
        git(repo, &args)?;
        return list(repo);
    }
    let (reference, hash) = verified(repo, &payload)?;
    match action {
        "stash_show" => Ok(
            json!({"patch":git(repo,&["stash","show","--patch","--include-untracked","--no-ext-diff",&hash])?}),
        ),
        "stash_apply" => {
            git(repo, &["stash", "apply", "--index", &hash])?;
            Ok(json!(true))
        }
        "stash_pop" => {
            git(repo, &["stash", "apply", "--index", &hash])?;
            // An external process may have changed the stash list during apply.
            let (current, _) = verified(repo, &payload)?;
            git(repo, &["stash", "drop", &current])?;
            Ok(json!(true))
        }
        "stash_drop" => {
            git(repo, &["stash", "drop", &reference])?;
            Ok(json!(true))
        }
        _ => Err("Unknown stash action".into()),
    }
}
