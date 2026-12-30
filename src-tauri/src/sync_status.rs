use super::git;
use serde_json::{json, Value};
use std::path::Path;

pub fn read(repo: &Path, branch: &str) -> Value {
    if branch.is_empty() { return json!({"state":"detached"}); }
    let reference = format!("refs/heads/{branch}");
    let refs = match git(repo, &["for-each-ref", "--format=%(refname)%00%(upstream)", &reference]) {
        Ok(raw) => raw,
        Err(_) => return json!({"state":"error","message":"Could not read the branch upstream"}),
    };
    let upstream = refs.lines().filter_map(|line|line.split_once('\0'))
        .find(|(name,_)|*name == reference).map(|(_,upstream)|upstream).unwrap_or("");
    if upstream.is_empty() { return json!({"state":"no_upstream"}); }
    match git(repo, &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]) {
        Ok(raw) => {
            let counts: Vec<_> = raw.split_whitespace().filter_map(|n|n.parse::<u64>().ok()).collect();
            if counts.len() == 2 { json!({"state":"tracking","upstream":upstream,"ahead":counts[0],"behind":counts[1]}) }
            else { json!({"state":"error","message":"Invalid synchronization status"}) }
        }
        Err(_) => json!({"state":"error","upstream":upstream,"message":"Could not compare with the configured upstream"}),
    }
}
