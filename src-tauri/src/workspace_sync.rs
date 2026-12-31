use super::{git, history_actions};
use serde_json::{json, Value};
use std::path::Path;

fn unsafe_reason(repo: &Path) -> Result<Option<&'static str>, String> {
    if !history_actions::in_progress(repo).is_empty() {
        return Ok(Some("A Git operation is in progress"));
    }
    if !git(repo, &["status", "--porcelain=v1", "--untracked-files=normal"])?.trim().is_empty() {
        return Ok(Some("Working tree is dirty"));
    }
    Ok(None)
}

// Called under the repository mutation gate. Fetch only after checking local safety.
pub fn pull(repo: &Path) -> Result<Value, String> {
    let skip = |reason: &str| json!({"state":"skipped","reason":reason});
    if let Some(reason) = unsafe_reason(repo)? { return Ok(skip(reason)); }
    let identity = || -> Result<(String, String, String), String> {
        Ok((git(repo, &["symbolic-ref", "--quiet", "HEAD"])?.trim().to_owned(),
            git(repo, &["rev-parse", "--verify", "HEAD"])?.trim().to_owned(),
            git(repo, &["rev-parse", "--symbolic-full-name", "@{upstream}"])?.trim().to_owned()))
    };
    let before = match identity() {
        Ok(value) if !value.2.is_empty() => value,
        _ => return Ok(skip("No configured upstream")),
    };
    git(repo, &["fetch"])?;
    if identity().ok().as_ref() != Some(&before) {
        return Ok(skip("Branch or upstream changed during fetch"));
    }
    if let Some(reason) = unsafe_reason(repo)? { return Ok(skip(reason)); }
    let target = git(repo, &["rev-parse", "--verify", "@{upstream}^{}"])?;
    let target = target.trim();
    let range = format!("{}...{target}", before.1);
    let counts = git(repo, &["rev-list", "--left-right", "--count", &range])?;
    let counts = counts.split_whitespace().map(str::parse::<u64>).collect::<Result<Vec<_>, _>>()
        .map_err(|_| "Invalid upstream comparison".to_owned())?;
    if counts.len() != 2 { return Err("Invalid upstream comparison".into()); }
    if counts[0] > 0 && counts[1] > 0 { return Ok(skip("Branch has diverged from upstream")); }
    if counts[1] == 0 { return Ok(skip("No incoming commits")); }
    if identity().ok().as_ref() != Some(&before) || unsafe_reason(repo)?.is_some() {
        return Ok(skip("Repository changed during synchronization"));
    }
    git(repo, &["merge", "--ff-only", "--", target])?;
    Ok(json!({"state":"completed"}))
}
