use super::{blob_preview, checked_file, run};
use serde_json::{json, Value};
use std::{io::Write, path::Path, process::Stdio};

pub fn diff(repo: &Path, path: &str, staged: bool) -> Result<String, String> {
    if path.is_empty()
        || Path::new(path).is_absolute()
        || Path::new(path)
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return Err("Invalid file path".into());
    }
    let index = format!(":{path}");
    let original = blob_preview::from_git(repo, &if staged { format!("HEAD:{path}") } else { index.clone() })?;
    let modified = if staged {
        blob_preview::from_git(repo, &index)?
    } else if repo.join(path).exists() {
        blob_preview::from_file(&checked_file(repo, path)?)?
    } else {
        blob_preview::Preview::Text(String::new())
    };
    if matches!(original, blob_preview::Preview::TooLarge) || matches!(modified, blob_preview::Preview::TooLarge) {
        return Err("Partial staging is unavailable for files above the 2 MiB limit".into());
    }
    if matches!(original, blob_preview::Preview::Binary) || matches!(modified, blob_preview::Preview::Binary) {
        return Err("Partial staging is available for UTF-8 text files only".into());
    }
    if blob_preview::exceeds_line_limit(&original) || blob_preview::exceeds_line_limit(&modified) {
        return Err("Partial staging is unavailable above the 64,000 line limit".into());
    }
    let mut args = vec![
        "--literal-pathspecs",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--no-renames",
        "--unified=3",
    ];
    if staged {
        args.extend(["--cached", "-R"]);
    }
    args.extend(["--", path]);
    let bytes = run(repo, &args)?;
    let patch = String::from_utf8(bytes).map_err(|_| "Only UTF-8 text can be staged partially")?;
    if patch.lines().any(|l| {
        l.starts_with("new file mode ")
            || l.starts_with("deleted file mode ")
            || l.starts_with("old mode ")
            || l.starts_with("new mode ")
            || l.starts_with("Binary files ")
            || l.starts_with("GIT binary patch")
    }) {
        return Err("Partial staging is available for modified text files".into());
    }
    Ok(patch)
}

fn old_start(header: &str) -> Result<i64, String> {
    header
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.strip_prefix('-'))
        .and_then(|s| s.split(',').next())
        .and_then(|s| s.parse().ok())
        .ok_or("Invalid hunk header".into())
}

pub fn build(patch: &str, selected: &[usize]) -> Result<String, String> {
    let lines: Vec<&str> = patch.split_inclusive('\n').collect();
    let first = lines
        .iter()
        .position(|l| l.starts_with("@@ "))
        .ok_or("No text hunks")?;
    let mut out: String = lines[..first]
        .iter()
        .filter(|l| !l.starts_with("index "))
        .copied()
        .collect();
    let mut delta = 0i64;
    let mut i = first;
    let mut used = 0usize;
    while i < lines.len() {
        if !lines[i].starts_with("@@ ") {
            return Err("Invalid patch".into());
        }
        let start = old_start(lines[i])?;
        i += 1;
        let mut body = String::new();
        let mut old_count = 0i64;
        let mut new_count = 0i64;
        let mut changes = 0usize;
        let mut included = false;
        while i < lines.len() && !lines[i].starts_with("@@ ") {
            let line = lines[i];
            match line.as_bytes().first() {
                Some(b' ') => {
                    body.push_str(line);
                    old_count += 1;
                    new_count += 1;
                    included = true;
                }
                Some(b'-') => {
                    if selected.contains(&i) {
                        body.push_str(line);
                        changes += 1;
                    } else {
                        body.push(' ');
                        body.push_str(&line[1..]);
                        new_count += 1;
                    }
                    old_count += 1;
                    included = true;
                }
                Some(b'+') => {
                    included = selected.contains(&i);
                    if included {
                        body.push_str(line);
                        new_count += 1;
                        changes += 1;
                    }
                }
                Some(b'\\') => {
                    if included {
                        body.push_str(line);
                    }
                }
                _ => return Err("Invalid patch body".into()),
            }
            i += 1;
        }
        if changes > 0 {
            let new_start = start
                + delta
                + if old_count == 0 {
                    1
                } else if new_count == 0 {
                    -1
                } else {
                    0
                };
            out.push_str(&format!(
                "@@ -{start},{old_count} +{new_start},{new_count} @@\n"
            ));
            out.push_str(&body);
            delta += new_count - old_count;
            used += changes;
        }
    }
    if used == 0 || used != selected.len() {
        return Err("Select valid changed lines".into());
    }
    Ok(out)
}

pub fn apply(repo: &Path, path: &str, payload: Value) -> Result<Value, String> {
    let staged = payload["staged"].as_bool().ok_or("Missing staging mode")?;
    let expected = payload["expected"]
        .as_str()
        .ok_or("Missing patch snapshot")?;
    let current = diff(repo, path, staged)?;
    if current != expected {
        return Err("Diff changed externally. Reopen partial staging.".into());
    }
    let selected: Vec<usize> =
        serde_json::from_value(payload["lines"].clone()).map_err(|e| e.to_string())?;
    let patch = build(&current, &selected)?;
    for check in [true, false] {
        let mut command = super::background_command("git");
        command
            .arg("-C")
            .arg(repo)
            .args(["apply", "--cached", "--whitespace=nowarn"]);
        if check {
            command.arg("--check");
        }
        let mut child = command
            .arg("-")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        child
            .stdin
            .take()
            .ok_or("Cannot open Git stdin")?
            .write_all(patch.as_bytes())
            .map_err(|e| e.to_string())?;
        let result = child.wait_with_output().map_err(|e| e.to_string());
        if !check || result.as_ref().map_or(true, |output| !output.status.success()) {
            let args = if check {
                vec!["apply", "--cached", "--whitespace=nowarn", "--check", "-"]
            } else {
                vec!["apply", "--cached", "--whitespace=nowarn", "-"]
            };
            super::git_console::record(repo, &args, &result);
        }
        let result = result?;
        if !result.status.success() {
            return Err(String::from_utf8_lossy(&result.stderr).trim().to_string());
        }
    }
    Ok(json!(true))
}
