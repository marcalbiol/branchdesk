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
            "--decorate=full",
            "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1f%D%x1e",
        ],
    )?;
    Ok(parse(&output))
}

fn parse(output: &str) -> Value {
    let entries: Vec<Value> = output
        .split('\x1e')
        .filter_map(|row| {
            let fields: Vec<&str> = row.trim_start_matches(['\n', '\r']).split('\x1f').collect();
            if fields.len() == 6 {
                Some(
                    json!({"hash": fields[0], "parents": fields[1], "author": fields[2],
                "date": fields[3], "subject": fields[4], "refs": fields[5]}),
                )
            } else {
                None
            }
        })
        .collect();
    json!(entries)
}

// Filters are applied by Git before pagination so older matches remain discoverable.
pub fn search(repo: &Path, options: &str, offset: &str) -> Result<Value, String> {
    let options: Value = serde_json::from_str(options).map_err(|e| e.to_string())?;
    let offset: usize = offset.parse().map_err(|_| "Invalid history offset")?;
    if offset > 1_000_000 {
        return Err("History offset exceeds limit".into());
    }
    let field = |key: &str| options[key].as_str().unwrap_or("").trim().to_owned();
    let reference = field("reference");
    let text = field("text");
    let author = field("author");
    let path = field("path");
    if [reference.as_str(), text.as_str(), author.as_str(), path.as_str()]
        .iter().any(|s| s.len() > 1024 || s.contains(['\0', '\n', '\r'])) {
        return Err("Invalid history filter".into());
    }
    if !reference.is_empty() && reference != "HEAD" {
        if !["refs/heads/", "refs/remotes/", "refs/tags/"].iter().any(|prefix| reference.starts_with(prefix)) {
            return Err("Invalid history reference".into());
        }
        git(repo, &["check-ref-format", &reference])?;
    }
    if !path.is_empty() && (path.contains('\\') || path.contains(':') ||
        Path::new(&path).components().any(|part| !matches!(part, std::path::Component::Normal(_)))) {
        return Err("Select a repository-relative path".into());
    }
    let mut args = vec!["--literal-pathspecs".to_owned(), "log".into(), "--topo-order".into(),
        "-100".into(), format!("--skip={offset}"), "--date=iso-strict".into(),
        "--decorate=full".into(), "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1f%D%x1e".into(), "--fixed-strings".into(), "--regexp-ignore-case".into()];
    if options["firstParent"] == true { args.push("--first-parent".into()); }
    if !author.is_empty() { args.push(format!("--author={author}")); }
    match field("age").as_str() {
        "" | "all" => (),
        "7d" => args.push("--since=7 days ago".into()),
        "30d" => args.push("--since=30 days ago".into()),
        "1y" => args.push("--since=1 year ago".into()),
        _ => return Err("Invalid date filter".into()),
    }
    let hash = if text.len() >= 4 && text.len() <= 40 && text.bytes().all(|c| c.is_ascii_hexdigit()) {
        git(repo, &["rev-parse", "--verify", "--end-of-options", &format!("{text}^{{commit}}")])
            .ok().map(|s| s.trim().to_owned())
    } else { None };
    if let Some(hash) = hash {
        let reachable = if reference.is_empty() {
            !git(repo, &["for-each-ref", "--contains", &hash, "--format=%(refname)"])?.trim().is_empty()
                || git(repo, &["merge-base", "--is-ancestor", &hash, "HEAD"]).is_ok()
        } else { git(repo, &["merge-base", "--is-ancestor", &hash, &reference]).is_ok() };
        if !reachable || offset > 0 { return Ok(json!([])); }
        args.push("--no-walk".into());
        args.push(hash);
    } else {
        if !text.is_empty() { args.push(format!("--grep={text}")); }
        if reference.is_empty() { args.push("--all".into()); } else { args.push(reference); }
    }
    args.push("--".into());
    if !path.is_empty() { args.push(path); }
    let borrowed: Vec<&str> = args.iter().map(String::as_str).collect();
    Ok(parse(&git(repo, &borrowed)?))
}
