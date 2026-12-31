use super::{git, git_console, revisions};
use serde_json::{json, Value};
use std::{
    hash::{Hash, Hasher},
    path::Path,
};

fn branch_ref(repo: &Path, branch: &str) -> Result<String, String> {
    if branch.is_empty()
        || branch.starts_with('-')
        || branch == "HEAD"
        || branch.contains(['\n', '\r', '\0'])
    {
        return Err("Invalid branch name".into());
    }
    let reference = format!("refs/heads/{branch}");
    git(repo, &["check-ref-format", &reference])?;
    Ok(reference)
}

fn remotes(repo: &Path) -> Result<Vec<String>, String> {
    Ok(git(repo, &["remote"])?.lines().map(str::to_owned).collect())
}

// Inspect the push URL, which can differ from the fetch URL. Never return it to the UI.
fn push_url(repo: &Path, remote: &str) -> Result<(String, String), String> {
    if remote.is_empty() || remote.starts_with('-') || !remotes(repo)?.iter().any(|r| r == remote) {
        return Err("Select an existing remote".into());
    }
    let raw = git(
        repo,
        &["remote", "get-url", "--push", "--all", "--", remote],
    )?;
    let urls: Vec<_> = raw.lines().filter(|s| !s.is_empty()).collect();
    if urls.len() != 1 {
        return Err("A single push URL is required".into());
    }
    let url = urls[0].to_owned();
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    url.hash(&mut hasher);
    Ok((url, hasher.finish().to_string()))
}

fn remote_head(repo: &Path, url: &str, reference: &str) -> Result<Option<String>, String> {
    let raw = git_console::with_recording(false, || {
        git(repo, &["ls-remote", "--refs", "--", url, reference])
    })
    .map_err(|_| {
        "Could not read the push destination. Check the remote connection and credentials."
            .to_string()
    })?;
    for line in raw.lines() {
        let Some((hash, name)) = line.split_once('\t') else {
            continue;
        };
        if name == reference
            && matches!(hash.len(), 40 | 64)
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Ok(Some(hash.to_owned()));
        }
    }
    Ok(None)
}

pub fn preview(repo: &Path, branch: &str, options: &str) -> Result<Value, String> {
    let options: Value = serde_json::from_str(if options.is_empty() { "{}" } else { options })
        .map_err(|e| e.to_string())?;
    let branch = if branch.is_empty() {
        git(repo, &["symbolic-ref", "--quiet", "--short", "HEAD"])
            .map_err(|_| "Select a local branch before pushing".to_string())?
            .trim()
            .to_owned()
    } else {
        branch.to_owned()
    };
    let reference = branch_ref(repo, &branch)?;
    git(repo, &["show-ref", "--verify", &reference])?;
    let head = revisions::commit(repo, &reference)?;
    let remotes = remotes(repo)?;
    let tracking = git(
        repo,
        &[
            "for-each-ref",
            "--format=%(upstream:remotename)%00%(upstream:remoteref)",
            &reference,
        ],
    )?;
    let (tracking_remote, tracking_ref) = tracking.trim_end().split_once('\0').unwrap_or(("", ""));
    let remote = options["remote"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if remotes.iter().any(|r| r == tracking_remote) {
                tracking_remote
            } else if remotes.iter().any(|r| r == "origin") {
                "origin"
            } else {
                remotes.first().map(String::as_str).unwrap_or("")
            }
        })
        .to_owned();
    let destination = options["destination"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| {
            if remote == tracking_remote {
                tracking_ref
                    .strip_prefix("refs/heads/")
                    .unwrap_or(&branch)
                    .to_owned()
            } else {
                branch.clone()
            }
        });
    let target = branch_ref(repo, &destination)?;
    if remote.is_empty() {
        return Ok(
            json!({"branch":branch,"head":head,"remotes":remotes,"remote":"","destination":destination,"hasUpstream":!tracking_remote.is_empty(),
            "remoteHead":null,"token":"","commits":[],"truncated":false,"forceAllowed":false}),
        );
    }
    let (url, token) = push_url(repo, &remote)?;
    let remote_head = remote_head(repo, &url, &target)?;
    if let Some(ref hash) = remote_head {
        revisions::commit(repo, hash).map_err(|_| {
            "The remote commit is not available locally. Fetch the remote and review again."
                .to_string()
        })?;
    }
    let mut args = vec![
        "log",
        "--max-count=101",
        "--date=iso-strict",
        "--format=%H%x1f%an%x1f%ad%x1f%s%x1e",
        &head,
    ];
    if let Some(ref hash) = remote_head {
        args.push("--not");
        args.push(hash);
    }
    args.push("--");
    let raw = git(repo, &args)?;
    let commits: Vec<_> = raw.split('\x1e').filter_map(|row| {
        let fields: Vec<_> = row.trim_start_matches(['\n', '\r']).split('\x1f').collect();
        (fields.len() == 4).then(|| json!({"hash":fields[0],"author":fields[1],"date":fields[2],"subject":fields[3]}))
    }).collect();
    let force_allowed = remote_head.is_some()
        && !["main", "master"]
            .iter()
            .any(|b| branch == *b || destination == *b);
    Ok(
        json!({"branch":branch,"head":head,"remotes":remotes,"remote":remote,"destination":destination,"hasUpstream":!tracking_remote.is_empty(),
        "remoteHead":remote_head,"token":token,"commits":commits.iter().take(100).collect::<Vec<_>>(),
        "truncated":commits.len()>100,"forceAllowed":force_allowed}),
    )
}

pub fn files(repo: &Path, _arg: &str, options: &str) -> Result<Value, String> {
    let options: Value = serde_json::from_str(options).map_err(|e| e.to_string())?;
    let head = revisions::commit(
        repo,
        options["head"].as_str().ok_or("Missing source commit")?,
    )?;
    let raw = if let Some(base) = options["remoteHead"].as_str() {
        let base = revisions::commit(repo, base)?;
        super::run(
            repo,
            &[
                "diff",
                "--no-renames",
                "--name-status",
                "-z",
                &base,
                &head,
                "--",
            ],
        )?
    } else {
        let paths = super::run(repo, &["ls-tree", "-r", "--name-only", "-z", &head])?;
        let files: Vec<_> = paths
            .split(|b| *b == 0)
            .filter(|p| !p.is_empty())
            .take(5001)
            .map(|p| json!({"status":"A","path":String::from_utf8_lossy(p)}))
            .collect();
        return Ok(
            json!({"files":files.iter().take(5000).collect::<Vec<_>>(),"truncated":files.len()>5000}),
        );
    };
    let fields: Vec<_> = raw.split(|b| *b == 0).filter(|p| !p.is_empty()).collect();
    let files: Vec<_> = fields.chunks_exact(2).take(5001).map(|p|
        json!({"status":String::from_utf8_lossy(p[0]),"path":String::from_utf8_lossy(p[1])})).collect();
    Ok(json!({"files":files.iter().take(5000).collect::<Vec<_>>(),"truncated":files.len()>5000}))
}

// Only update the conventional tracking ref when its fetch mapping is unambiguous.
// The old object is captured before pushing and checked atomically by update-ref.
fn tracking_ref(repo: &Path, remote: &str, destination: &str) -> Option<(String, String)> {
    let specs = git(
        repo,
        &["config", "--get-all", &format!("remote.{remote}.fetch")],
    )
    .ok()?;
    let expected = format!("+refs/heads/*:refs/remotes/{remote}/*");
    if specs.lines().collect::<Vec<_>>() != [expected.as_str()] {
        return None;
    }
    let reference = format!("refs/remotes/{remote}/{destination}");
    git(repo, &["check-ref-format", &reference]).ok()?;
    let old = git(repo, &["show-ref", "--verify", "--hash", &reference])
        .unwrap_or_default()
        .trim()
        .to_owned();
    Some((reference, old))
}

pub fn execute(repo: &Path, branch: &str, options: &str) -> Result<Value, String> {
    let options: Value = serde_json::from_str(options).map_err(|e| e.to_string())?;
    let source = branch_ref(repo, branch)?;
    let head = revisions::commit(repo, &source)?;
    if options["head"].as_str() != Some(head.as_str()) {
        return Err("The local branch changed. Review the push again.".into());
    }
    let remote = options["remote"].as_str().ok_or("Select a remote")?;
    let destination = options["destination"]
        .as_str()
        .ok_or("Select a destination")?;
    let target = branch_ref(repo, destination)?;
    let (url, token) = push_url(repo, remote)?;
    if options["token"].as_str() != Some(token.as_str()) {
        return Err("The push URL changed. Review the push again.".into());
    }
    let expected = options["remoteHead"].as_str();
    let actual = remote_head(repo, &url, &target)?;
    if actual.as_deref() != expected {
        return Err("The remote branch changed. Review the push again.".into());
    }
    let force = options["force"] == true;
    if force
        && (expected.is_none()
            || ["main", "master"].contains(&branch)
            || ["main", "master"].contains(&destination))
    {
        return Err("Force push is unavailable for this branch".into());
    }
    let spec = format!("{head}:{target}");
    let lease = format!("--force-with-lease={target}:{}", expected.unwrap_or(""));
    let tracking = tracking_ref(repo, remote, destination);
    let mut args = vec!["push"];
    if force {
        args.push(&lease);
    }
    args.extend(["--", &url, &spec]);
    // Git may include credentials in its output. Do not retain it in the console.
    git_console::with_recording(false, || git(repo, &args)).map_err(|error| {
        let clean = error
            .replace(&url, "[remote]")
            .lines()
            .filter(|line| !line.contains("://") && !line.contains('@'))
            .collect::<Vec<_>>()
            .join("\n");
        if clean.is_empty() {
            "Git push failed. Check the remote connection and branch permissions.".into()
        } else {
            clean
        }
    })?;
    let mut warning = None;
    if let Some((reference, old)) = tracking {
        if git(repo, &["update-ref", &reference, &head, &old]).is_err() {
            warning =
                Some("Push succeeded. The local tracking reference changed; fetch to refresh it.");
        }
    } else {
        warning = Some("Push succeeded. Fetch to refresh the custom remote tracking references.");
    }
    if options["setUpstream"] == true {
        if revisions::commit(repo, &source).ok().as_deref() != Some(head.as_str()) {
            warning = Some("Push succeeded, but the branch changed before upstream could be set.");
        } else if git(
            repo,
            &[
                "config",
                "--local",
                "--replace-all",
                &format!("branch.{branch}.remote"),
                remote,
            ],
        )
        .is_err()
            || git(
                repo,
                &[
                    "config",
                    "--local",
                    "--replace-all",
                    &format!("branch.{branch}.merge"),
                    &target,
                ],
            )
            .is_err()
        {
            warning = Some("Push succeeded, but the upstream configuration could not be saved.");
        }
    }
    Ok(json!({"ok":true,"warning":warning}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };

    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let id = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let dir = std::env::temp_dir().join(format!(
                "branchdesk-push-review-{}-{id}",
                std::process::id()
            ));
            fs::create_dir_all(&dir).unwrap();
            let repo = dir.join("repo");
            let remote = dir.join("remote.git");
            fs::create_dir_all(&repo).unwrap();
            fs::create_dir_all(&remote).unwrap();
            git(&repo, &["init", "-b", "topic"]).unwrap();
            git(&remote, &["init", "--bare"]).unwrap();
            git(&repo, &["config", "user.name", "Test"]).unwrap();
            git(&repo, &["config", "user.email", "test@example.invalid"]).unwrap();
            git(
                &repo,
                &["remote", "add", "origin", remote.to_str().unwrap()],
            )
            .unwrap();
            fs::write(repo.join("a.txt"), "first\n").unwrap();
            git(&repo, &["add", "."]).unwrap();
            git(&repo, &["commit", "-m", "first"]).unwrap();
            Self(dir)
        }
        fn repo(&self) -> PathBuf {
            self.0.join("repo")
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn preview_and_push_new_branch_then_increment() {
        let fixture = Fixture::new();
        let repo = fixture.repo();
        let first = preview(&repo, "", "{}").unwrap();
        assert_eq!(first["branch"], "topic");
        assert!(first["remoteHead"].is_null());
        assert_eq!(first["commits"].as_array().unwrap().len(), 1);
        execute(&repo, "topic", &first.to_string()).unwrap();
        fs::write(repo.join("a.txt"), "second\n").unwrap();
        git(&repo, &["commit", "-am", "second"]).unwrap();
        let second = preview(&repo, "topic", "{}").unwrap();
        assert_eq!(second["commits"].as_array().unwrap().len(), 1);
        let files = files(&repo, "", &second.to_string()).unwrap();
        assert_eq!(files["files"][0]["path"], "a.txt");
        execute(&repo, "topic", &second.to_string()).unwrap();
    }

    #[test]
    fn stale_head_and_remote_are_rejected_and_main_cannot_force() {
        let fixture = Fixture::new();
        let repo = fixture.repo();
        let first = preview(&repo, "topic", "{}").unwrap();
        execute(&repo, "topic", &first.to_string()).unwrap();
        let stale_remote = preview(&repo, "topic", "{}").unwrap();
        fs::write(repo.join("a.txt"), "second\n").unwrap();
        git(&repo, &["commit", "-am", "second"]).unwrap();
        assert!(execute(&repo, "topic", &stale_remote.to_string()).is_err());
        let fresh = preview(&repo, "topic", "{}").unwrap();
        execute(&repo, "topic", &fresh.to_string()).unwrap();
        let mut force = stale_remote;
        force["head"] = fresh["head"].clone();
        force["force"] = json!(true);
        assert!(execute(&repo, "topic", &force.to_string()).is_err());
        let mut protected = preview(&repo, "topic", r#"{"destination":"main"}"#).unwrap();
        assert_eq!(protected["forceAllowed"], false);
        protected["force"] = json!(true);
        assert!(execute(&repo, "topic", &protected.to_string()).is_err());
    }

    #[test]
    fn force_push_requires_the_reviewed_remote_head() {
        let fixture = Fixture::new();
        let repo = fixture.repo();
        let first = preview(&repo, "topic", "{}").unwrap();
        execute(&repo, "topic", &first.to_string()).unwrap();
        fs::write(repo.join("a.txt"), "second\n").unwrap();
        git(&repo, &["commit", "-am", "second"]).unwrap();
        let second = preview(&repo, "topic", "{}").unwrap();
        execute(&repo, "topic", &second.to_string()).unwrap();
        git(&repo, &["reset", "--hard", first["head"].as_str().unwrap()]).unwrap();
        let mut force = preview(&repo, "topic", "{}").unwrap();
        assert_eq!(force["forceAllowed"], true);
        force["force"] = json!(true);
        execute(&repo, "topic", &force.to_string()).unwrap();

        let mut stale = preview(&repo, "topic", "{}").unwrap();
        stale["force"] = json!(true);
        let tree = git(&repo, &["rev-parse", "HEAD^{tree}"]).unwrap();
        let next = git(
            &repo,
            &[
                "commit-tree",
                tree.trim(),
                "-p",
                first["head"].as_str().unwrap(),
                "-m",
                "remote change",
            ],
        )
        .unwrap();
        let remote = fixture.0.join("remote.git");
        git(
            &repo,
            &[
                "push",
                "--",
                remote.to_str().unwrap(),
                &format!("{}:refs/heads/topic", next.trim()),
            ],
        )
        .unwrap();
        assert!(execute(&repo, "topic", &stale.to_string()).is_err());
        assert_eq!(
            git(&remote, &["rev-parse", "refs/heads/topic"])
                .unwrap()
                .trim(),
            next.trim()
        );
    }
}
