#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Serialize;
use serde_json::{json, Value};
mod conflicts;
mod blob_preview;
mod branch_actions;
mod history_actions;
mod history_page;
mod sync_status;
mod workspace_sync;
mod commit_context;
mod git_console;
mod operation_gate;
mod push_review;
mod partial;
mod project_files;
mod file_history;
mod content_search;
mod read_cancel;
mod repo_watch;
mod rebase;
mod repo_tools;
mod revisions;
mod stashes;
mod media_review;
mod external_tools;
mod hosting;
mod development_checkout;
mod repository_extensions;
mod shelves;
mod terminal;
mod run_profiles;
use std::{
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[cfg(test)]
thread_local! {
    static GIT_CALLS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

// GUI applications must not open a console window for each Git command.
fn background_command(program: &str) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn run(repo: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    #[cfg(test)]
    GIT_CALLS.set(GIT_CALLS.get() + 1);
    let mut command = background_command("git");
    if args == ["remote", "-v"] {
        command.env("LC_ALL", "C");
    }
    if args.first() == Some(&"status") {
        // Background status checks should not rewrite the index.
        command.env("GIT_OPTIONAL_LOCKS", "0");
    }
    command
        .arg("-C")
        .arg(repo)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    let result = read_cancel::output(&mut command);
    git_console::record(repo, args, &result);
    let output = result?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        } else {
            stderr
        });
    }
    Ok(output.stdout)
}
fn git(repo: &Path, args: &[&str]) -> Result<String, String> {
    Ok(String::from_utf8_lossy(&run(repo, args)?).into_owned())
}
fn root(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    let s = git(&p, &["rev-parse", "--show-toplevel"])?;
    Ok(PathBuf::from(s.trim()))
}
fn checked_file(repo: &Path, name: &str) -> Result<PathBuf, String> {
    let relative = Path::new(name);
    if relative.is_absolute()
        || relative
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return Err("Invalid repository path".into());
    }
    let path = repo.join(relative);
    let canonical = fs::canonicalize(&path).map_err(|e| e.to_string())?;
    let canonical_root = fs::canonicalize(repo).map_err(|e| e.to_string())?;
    if !canonical.starts_with(canonical_root) || !canonical.is_file() {
        return Err("File outside repository".into());
    }
    Ok(canonical)
}
#[derive(Serialize)]
struct Change {
    path: String,
    index: String,
    work: String,
    old: Option<String>,
    conflict: bool,
}
fn changes(repo: &Path) -> Result<Vec<Change>, String> {
    let raw = run(
        repo,
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    )?;
    let fields: Vec<&[u8]> = raw.split(|b| *b == 0).collect();
    let mut result = Vec::new();
    let mut i = 0;
    while i < fields.len() {
        let f = fields[i];
        i += 1;
        if f.len() < 4 {
            continue;
        }
        let x = f[0] as char;
        let y = f[1] as char;
        let path = String::from_utf8_lossy(&f[3..]).into_owned();
        let old = if matches!(x, 'R' | 'C') || matches!(y, 'R' | 'C') {
            let v = fields
                .get(i)
                .map(|p| String::from_utf8_lossy(p).into_owned());
            i += 1;
            v
        } else {
            None
        };
        let conflict = matches!(
            (x, y),
            ('D', 'D')
                | ('A', 'U')
                | ('U', 'D')
                | ('U', 'A')
                | ('D', 'U')
                | ('A', 'A')
                | ('U', 'U')
        );
        result.push(Change {
            path,
            index: x.to_string(),
            work: y.to_string(),
            old,
            conflict,
        });
    }
    Ok(result)
}
fn optional_git(repo: &Path, args: &[&str]) -> String {
    git(repo, args).unwrap_or_default()
}
// Use only fetch URLs. Unknown formats (including translated markers and
// partial-clone annotations) fall back to Git's per-remote lookup.
fn remote_metadata(repo: &Path) -> (Vec<String>, Vec<Value>) {
    if let Ok(output) = git(repo, &["remote", "-v"]) {
        let mut names = Vec::new();
        let mut details = Vec::new();
        let mut valid = true;
        for line in output.lines() {
            let Some((name, value)) = line.split_once('\t') else {
                valid = false;
                break;
            };
            if let Some(url) = value.strip_suffix(" (fetch)") {
                if url.contains('\t') || url.contains(" [") || url.trim().is_empty() {
                    valid = false;
                    break;
                }
                if names.last().map(String::as_str) != Some(name) {
                    names.push(name.to_string());
                    details.push(json!({"name":name,"url":url.trim()}));
                }
            } else if !value.ends_with(" (push)") || names.last().map(String::as_str) != Some(name)
            {
                valid = false;
                break;
            }
        }
        if valid {
            return (names, details);
        }
    }
    let names: Vec<String> = optional_git(repo, &["remote"])
        .lines()
        .map(String::from)
        .collect();
    let details = names
        .iter()
        .filter_map(|name| {
            let url = optional_git(repo, &["remote", "get-url", name]);
            (!url.trim().is_empty()).then(|| json!({"name":name,"url":url.trim()}))
        })
        .collect();
    (names, details)
}

fn execute(
    path: &str,
    action: &str,
    arg: Option<&str>,
    value: Option<&str>,
) -> Result<Value, String> {
    let a = arg.unwrap_or("");
    let v = value.unwrap_or("");
    if matches!(action, "open_light" | "open_worktree_light") {
        let target = if action == "open_worktree_light" {
            Some(repo_tools::open_worktree(Path::new(path), a)?)
        } else { None };
        let requested = target.as_ref().map(|t| t.root.as_path()).unwrap_or_else(|| Path::new(path));
        let paths = git(requested, &["rev-parse", "--show-toplevel", "--absolute-git-dir"])?;
        let mut lines = paths.lines();
        let (repo, git_dir) = match (lines.next(), lines.next(), lines.next()) {
            (Some(root), Some(dir), None) => (PathBuf::from(root), PathBuf::from(dir)),
            _ => {
                let read = |flag| git(requested, &["rev-parse", flag])
                    .map(|s| PathBuf::from(s.strip_suffix('\n').unwrap_or(&s)));
                (read("--show-toplevel")?, read("--absolute-git-dir")?)
            }
        };
        let branch = git(&repo, &["branch", "--show-current"])?.trim().to_owned();
        let refs = git(&repo, &["for-each-ref", "--format=%(refname:strip=2)", "refs/heads/"])?;
        let branches: Vec<&str> = refs.lines().collect();
        let (remotes, details) = remote_metadata(&repo);
        if let Some(target) = target { target.recheck(Path::new(a))?; }
        return Ok(json!({"path":repo.to_string_lossy(),"name":repo.file_name().unwrap_or_default().to_string_lossy(),
            "branch":branch,"branches":branches,"remotes":remotes,"remoteDetails":details,
            "changes":[],"historyKey":"","inProgress":history_actions::operation_at(&git_dir),
            "syncStatus":{"state":"loading"}}));
    }
    let checkout = if action == "open_worktree" {
        Some(repo_tools::open_worktree(Path::new(path), a)?)
    } else {
        None
    };
    // Ask Git for both paths together. A linked worktree has its own
    // operation markers, which may live outside the checkout.
    let (repo, git_dir) = if let Some(target) = &checkout {
        (target.root.clone(), Some(target.git_dir.clone()))
    } else if matches!(action, "open" | "status" | "status_metadata") {
        let paths = git(
            Path::new(path),
            &["rev-parse", "--show-toplevel", "--absolute-git-dir"],
        )?;
        let mut lines = paths.lines();
        match (lines.next(), lines.next(), lines.next()) {
            (Some(top), Some(dir), None) => (PathBuf::from(top), Some(PathBuf::from(dir))),
            _ => (root(path)?, None), // Embedded newline in a path.
        }
    } else {
        (root(path)?, None)
    };
    if matches!(action,"switch"|"checkout_prepare"|"checkout_smart"|"checkout_force"|"flow_start"|"flow_finish") {
        development_checkout::protect(&repo)?;
    }
    match action {
        "extensions_status"|"submodule_update"|"lfs_fetch"|"lfs_pull"|"flow_start"|"flow_finish" =>
            repository_extensions::run(&repo,action,a,v),
        "push_review_preview" => push_review::preview(&repo, a, v),
        "push_review_files" => push_review::files(&repo, a, v),
        "push_review_execute" => push_review::execute(&repo, a, v),
        "worktree_status" => Ok(json!({ "changes": changes(&repo)? })),
        "project_files" => project_files::list_with_options(&repo, a, v == "show-hidden"),
        "project_file_search" => project_files::search(&repo, a, v == "show-hidden"),
        "file_history" => file_history::page(&repo, a, v),
        "file_history_content" => file_history::content(&repo, a, v),
        "find_in_files" => content_search::search(&repo, a, v),
        "project_file_preview" => {
            let options: Value = serde_json::from_str(v).unwrap_or(Value::Null);
            project_files::preview_with_options(&repo, a,
                options["showHidden"].as_bool().unwrap_or(false),
                options["sensitiveConfirmed"].as_bool().unwrap_or(false))
        }
        "project_file_media" => media_review::preview(&repo,a,v),
        "project_file_save" => project_files::save(&repo, a, v),
        "branch_info" | "branch_create" | "branch_rename" | "branch_delete" | "branch_delete_force"
        | "branch_upstream" | "branch_push" | "branch_pull" | "branch_remote_delete"
        | "branch_rebase" | "branch_reset" | "branch_log" | "tag_log" | "remote_log" | "remote_list" | "branch_fetch"
        | "branch_merge_current" | "branch_rebase_onto_current" => {
            branch_actions::run(&repo, action, a, v)
        }
        "rebase_preview" => rebase::preview(&repo, a),
        "rebase_start" => rebase::start(&repo, serde_json::from_str(v).map_err(|e| e.to_string())?),
        "worktree_list" => repo_tools::worktree_list(&repo),
        "worktree_resolve_base" => Ok(json!({"commit":revisions::commit(&repo,a)?})),
        "worktree_create_from" => repo_tools::create_worktree(&repo,a,v),
        "worktree_add" | "worktree_remove" | "worktree_lock" | "worktree_unlock" => {
            repo_tools::worktree_action(&repo, action, a, v)
        }
        "reflog" => repo_tools::reflog(&repo),
        "recover_branch" => repo_tools::recover_branch(&repo, a, v),
        "blame" => repo_tools::blame(&repo, a),
        "tag_list" => repo_tools::tags(&repo),
        "tag_create" | "tag_delete" => repo_tools::tag_action(&repo, action, a, v),
        "cherry_pick" | "revert" | "amend" | "undo" | "continue" | "abort" => {
            history_actions::run(&repo, action, a)
        }
        "stash_list" => stashes::list(&repo),
        "shelf_list" | "shelf_preview" | "shelf_save" | "shelf_read" | "shelf_restore_preview" | "shelf_restore" => {
            shelves::action(&repo, action, if v.is_empty() { json!({}) } else { serde_json::from_str(v).map_err(|e| e.to_string())? })
        }
        "stash_create" | "stash_show" | "stash_apply" | "stash_pop" | "stash_drop" => {
            stashes::action(
                &repo,
                action,
                serde_json::from_str(v).map_err(|e| e.to_string())?,
            )
        }
        "partial_diff" => Ok(json!({"patch":partial::diff(&repo,a,v=="staged")?})),
        "partial_apply" => partial::apply(
            &repo,
            a,
            serde_json::from_str(v).map_err(|e| e.to_string())?,
        ),
        "revision_files" => revisions::files(&repo, a, v),
        "revision_content" => {
            let pair: Value = serde_json::from_str(v).map_err(|e| e.to_string())?;
            revisions::content_paths(
                &repo,
                a,
                pair["basePath"].as_str().unwrap_or(a),
                pair["base"].as_str().unwrap_or(""),
                pair["target"].as_str().ok_or("Missing revision")?,
            )
        }
        "open" | "open_worktree" | "status" | "status_metadata" => {
            let branch = optional_git(&repo, &["branch", "--show-current"])
                .trim()
                .to_string();
            let refs = git(
                &repo,
                &["for-each-ref", "--format=%(refname)%09%(objectname)%09%(upstream)"],
            )?;
            // Include all log-visible refs so external commits and fetches invalidate history.
            let mut history_hasher = std::collections::hash_map::DefaultHasher::new();
            refs.hash(&mut history_hasher);
            if branch.is_empty() {
                optional_git(&repo, &["rev-parse", "--verify", "HEAD"]).hash(&mut history_hasher);
            }
            let history_key = history_hasher.finish().to_string();
            let branches: Vec<&str> = refs
                .lines()
                .filter_map(|line| line.split_once('\t')?.0.strip_prefix("refs/heads/"))
                .collect();
            let operation = git_dir
                .as_deref()
                .map(history_actions::operation_at)
                .unwrap_or_else(|| history_actions::in_progress(&repo));
            let (remotes, remote_details) = remote_metadata(&repo);
            let sync = sync_status::read(&repo, &branch, &refs);
            let upstream = if sync["state"] == "tracking" {
                format!("{}\t{}", sync["ahead"], sync["behind"])
            } else { String::new() };
            let mut status = json!({"path":repo.to_string_lossy(),"name":repo.file_name().unwrap_or_default().to_string_lossy(),
                "branch":branch,"branches":branches,"historyKey":history_key,"remotes":remotes,"remoteDetails":remote_details,
                "aheadBehind":upstream.trim(),"syncStatus":sync,"inProgress":operation});
            if action != "status_metadata" { status["changes"] = json!(changes(&repo)?); }
            if let Some(target) = checkout {
                target.recheck(Path::new(a))?;
            }
            Ok(status)
        }
        "content" => {
            if a.is_empty()
                || Path::new(a).is_absolute()
                || Path::new(a)
                    .components()
                    .any(|c| !matches!(c, std::path::Component::Normal(_)))
            {
                return Err("Invalid path".into());
            }
            let head = format!("HEAD:{a}");
            let index = format!(":{a}");
            let original = blob_preview::from_git(&repo, if v == "staged" { &head } else { &index })?;
            let modified = if v == "staged" {
                blob_preview::from_git(&repo, &index)?
            } else if repo.join(a).exists() {
                blob_preview::from_file(&checked_file(&repo, a)?)?
            } else {
                blob_preview::Preview::Text(String::new())
            };
            Ok(blob_preview::pair(original, modified))
        }
        "conflict" => conflicts::inspect(&repo, a),
        "resolve" => conflicts::resolve(
            &repo,
            a,
            serde_json::from_str(v).map_err(|e| e.to_string())?,
        ),
        "stage_all" | "unstage_all" => {
            if changes(&repo)?.iter().any(|c| c.conflict) {
                return Err("Resolve conflicts before updating all files.".into());
            }
            if action == "stage_all" {
                git(&repo, &["add", "-A", "--"])?;
            } else {
                git(&repo, &["reset", "-q", "--", "."])?;
            }
            Ok(json!(true))
        }
        "stage" | "unstage" => {
            // A menu action can outlive its status snapshot. Don't resolve a
            // newly conflicted file or expand a filename as a Git pattern.
            let path = Path::new(a);
            if a.is_empty()
                || path
                    .components()
                    .any(|c| !matches!(c, std::path::Component::Normal(_)))
            {
                return Err("Invalid file path".into());
            }
            let entries = run(
                &repo,
                &["--literal-pathspecs", "ls-files", "--stage", "-z", "--", a],
            )?;
            for row in entries.split(|b| *b == 0).filter(|row| !row.is_empty()) {
                let (meta, name) = std::str::from_utf8(row)
                    .map_err(|_| "Invalid index entry")?
                    .split_once('\t')
                    .ok_or("Invalid index entry")?;
                if name != a {
                    return Err("Path now contains other files. Refresh first.".into());
                }
                if !meta.ends_with(" 0") {
                    return Err("Resolve the conflict before updating this file.".into());
                }
            }
            // A stale file path can have become a directory. Preserve tracked gitlinks.
            if action == "stage"
                && fs::symlink_metadata(repo.join(path)).is_ok_and(|m| m.is_dir())
                && !entries.starts_with(b"160000 ")
            {
                return Err("Path is now a directory. Refresh first.".into());
            }
            if action == "stage" {
                git(&repo, &["--literal-pathspecs", "add", "--", a])?;
            } else {
                git(&repo, &["--literal-pathspecs", "reset", "-q", "--", a])?;
            }
            Ok(json!(true))
        }
        "commit" => {
            if a.trim().is_empty() {
                return Err("Enter a commit message".into());
            }
            git(&repo, &["commit", "-m", a])?;
            Ok(json!(true))
        }
        "switch" => {
            git(&repo, &["switch", "--", a])?;
            Ok(json!(true))
        }
        "branch" => {
            git(&repo, &["switch", "-c", a])?;
            Ok(json!(true))
        }
        "merge" => {
            git(&repo, &["merge", "--no-edit", "--", a])?;
            Ok(json!(true))
        }
        "remote_add" => {
            if a.is_empty() || a.starts_with('-') || !valid_remote_url(v) {
                return Err("Invalid remote name or URL".into());
            }
            git(&repo, &["remote", "add", "--", a, v])?;
            Ok(json!(true))
        }
        "remote_remove" | "remote_set_url" => {
            if a.is_empty() || a.starts_with('-') || !git(&repo, &["remote"])?.lines().any(|name| name == a) {
                return Err("Unknown remote".into());
            }
            if action == "remote_remove" {
                git(&repo, &["remote", "remove", "--", a])?;
            } else {
                if !valid_remote_url(v) {
                    return Err("Invalid remote URL".into());
                }
                git(&repo, &["remote", "set-url", "--", a, v])?;
            }
            Ok(json!(true))
        }
        "remote_fetch" => {
            if a.is_empty() || a.starts_with('-') || !git(&repo,&["remote"])?.lines().any(|name|name==a) {
                return Err("Unknown remote".into());
            }
            git(&repo,&["fetch","--prune","--",a])?;
            Ok(json!(true))
        }
        "fetch" => {
            git(&repo, &["fetch", "--all", "--prune"])?;
            Ok(json!(true))
        }
        "pull" => {
            git(&repo, &["pull", "--ff-only"])?;
            Ok(json!(true))
        }
        "workspace_pull" => workspace_sync::pull(&repo),
        "push" => {
            git(&repo, &["push"])?;
            Ok(json!(true))
        }
        "log_page" => history_page::read(&repo, a),
        "history_search" => history_page::search(&repo, a, v),
        "commit_info" => commit_context::info(&repo, a),
        "commit_children" => commit_context::children(&repo, a),
        "commit_tree" => commit_context::tree(&repo, a),
        "commit_file" | "commit_local_file" => commit_context::file(&repo, a, v, action == "commit_local_file"),
        "commit_compare" => commit_context::compare(&repo, a),
        "commit_context" => commit_context::action(&repo, a, v),
        "log" => {
            let s = git(
                &repo,
                &[
                    "log",
                    "--all",
                    "--topo-order",
                    "-100",
                    "--date=iso-strict",
                    "--decorate=full",
                    "--format=%H%x1f%P%x1f%an%x1f%ad%x1f%s%x1f%D%x1e",
                ],
            )?;
            let entries:Vec<Value>=s.split('\x1e').filter_map(|row| {
                    let p:Vec<&str>=row.trim_start_matches(['\n','\r']).split('\x1f').collect();
                    if p.len()==6 {Some(json!({"hash":p[0],"parents":p[1],"author":p[2],"date":p[3],"subject":p[4],"refs":p[5]}))} else {None}
                }).collect();
            Ok(json!(entries))
        }
        _ => Err("Unknown operation".into()),
    }
}
fn valid_remote_url(url: &str) -> bool {
    if url.is_empty()
        || url.starts_with('-')
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return false;
    }
    if ["https://", "ssh://", "git://"].iter().any(|prefix| {
        url.strip_prefix(prefix)
            .is_some_and(|s| !s.is_empty() && !s.starts_with('/'))
    }) {
        return true;
    }
    // Accept the conventional user@host:path SSH form only.
    if let Some((authority, path)) = url.split_once(':') {
        if let Some((user, host)) = authority.split_once('@') {
            return !user.is_empty()
                && !host.is_empty()
                && !path.is_empty()
                && user
                    .chars()
                    .chain(host.chars())
                    .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
                && !host.starts_with('-')
                && !path.starts_with(':');
        }
    }
    false
}
// Git for Windows does not reliably accept the verbatim paths returned by
// canonicalize or native directory pickers.
fn git_path(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let text = path.to_string_lossy();
        if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{rest}"));
        }
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path.to_path_buf()
}

fn clone_into(url: &str, parent: &Path, name: &str) -> Result<PathBuf, String> {
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains(['/', '\\', ':', '\0'])
        || name.starts_with('-')
    {
        return Err("Invalid folder name".into());
    }
    let parent = git_path(parent);
    if !parent.is_absolute() {
        return Err("Select an absolute parent directory".into());
    }
    fs::create_dir_all(&parent).map_err(|e| format!("Cannot create parent directory: {e}"))?;
    let destination = parent.join(name);
    match fs::symlink_metadata(&destination) {
        Ok(_) => return Err("The destination already exists".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
        Err(e) => return Err(format!("Cannot inspect destination: {e}")),
    }
    // Git creates the destination directory itself.
    let output = background_command("git")
        .arg("clone")
        .arg("--")
        .arg(url)
        .arg(&destination)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("Cannot launch Git: {e}"));
    git_console::record(&destination, &["clone", "--", url, &destination.to_string_lossy()], &output);
    let output = output?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(destination)
}

#[tauri::command]
async fn clone_repository(url: String, parent: String, name: String) -> Result<String, String> {
    let permit = operation_gate::standalone().await?;
    tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        if !valid_remote_url(&url) {
            return Err("Invalid repository URL".into());
        }
        git_console::with_recording(true, || clone_into(&url, Path::new(&parent), &name))
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn git_request(
    path: String,
    action: String,
    arg: Option<String>,
    value: Option<String>,
    request_id: Option<String>,
    background: Option<bool>,
) -> Result<Value, String> {
    // Mutations, including fetch, must finish independently of navigation.
    let id = request_id.filter(|id| id.len() <= 100 &&
        matches!(action.as_str(), "open" | "open_worktree" | "open_light" | "open_worktree_light" | "status" | "status_metadata" | "worktree_status" | "content" | "log" | "log_page" | "history_search" |
            "tag_list" | "remote_list" | "branch_log" | "tag_log" | "remote_log" | "project_files" | "project_file_search" | "project_file_preview" |
            "worktree_list" | "reflog" | "stash_list" | "stash_show" | "shelf_list" | "shelf_preview" | "shelf_read" | "shelf_restore_preview" | "blame" | "branch_info" |
            "commit_info" | "commit_children" | "commit_tree" | "commit_file" | "commit_local_file" | "commit_compare" |
            "file_history" | "file_history_content" | "find_in_files"));
    let token = id.as_deref().map(read_cancel::register);
    let permit = operation_gate::acquire(&path, &action).await;
    let permit = match permit {
        Ok(permit) => permit,
        Err(error) => {
            if let Some(id) = id { read_cancel::finish(&id); }
            return Err(error);
        }
    };
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        let record = !background.unwrap_or(false) && matches!(action.as_str(), "stage" | "unstage" | "stage_all" | "unstage_all" |
            "commit" | "fetch" | "pull" | "workspace_pull" | "push" | "push_review_execute" | "switch" | "branch" | "merge" | "cherry_pick" |
            "revert" | "amend" | "undo" | "continue" | "abort" | "stash_create" | "stash_apply" |
            "stash_pop" | "stash_drop" | "remote_add" | "remote_remove" | "remote_set_url" | "remote_fetch" |
            "rebase_start" | "worktree_add" | "worktree_remove" | "worktree_lock" | "worktree_unlock" |
              "tag_create" | "tag_delete" | "partial_apply" | "resolve" | "recover_branch" |
              "submodule_update" | "lfs_fetch" | "lfs_pull" | "flow_start" | "flow_finish" |
            "branch_create" | "branch_delete" | "branch_delete_force" | "branch_rename" | "branch_upstream" |
            "branch_push" | "branch_pull" | "branch_remote_delete" | "branch_fetch" | "branch_rebase" |
            "branch_reset" | "branch_merge_current" | "branch_rebase_onto_current" | "commit_context");
        let result = git_console::with_recording(record, || read_cancel::with_token(token.clone(), || execute(&path, &action, arg.as_deref(), value.as_deref())));
        if read_cancel::is_cancelled(&token) { Err("Git read cancelled".into()) } else { result }
    }).await.map_err(|e| e.to_string());
    if let Some(id) = id { read_cancel::finish(&id); }
    result?
}
#[tauri::command]
fn cancel_git_reads(request_ids: Vec<String>) {
    read_cancel::cancel(request_ids);
}
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("--branchdesk-editor") {
        if rebase::editor(&args[1..]).is_err() {
            std::process::exit(1);
        }
        return;
    }
    use tauri::Manager;
    tauri::Builder::default()
        .manage(terminal::Terminals::default())
        .manage(run_profiles::Runs::default())
        .manage(repo_watch::RepoWatch::default())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let terminals = window.state::<terminal::Terminals>().inner().clone();
                terminals.close_all();
                window.state::<run_profiles::Runs>().close_all();
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            git_request,
            git_console::git_console_entries,
            git_console::clear_git_console,
            git_console::git_console_probe,
            cancel_git_reads,
            repo_watch::watch_repository,
            clone_repository,
            terminal::terminal_profiles,
            terminal::terminal_start,
            terminal::terminal_start_script,
            terminal::terminal_write,
            terminal::terminal_ack,
            terminal::terminal_resize,
            terminal::terminal_close,
            run_profiles::run_start,
            run_profiles::run_port_probe,
            external_tools::open_external_editor,
            external_tools::open_external_browser,
            hosting::hosting_account_set,
            hosting::hosting_account_delete,
            hosting::hosting_request,
            hosting::hosting_review,
            run_profiles::run_snapshot,
            run_profiles::run_stop,
            run_profiles::run_release,
            run_profiles::run_secret_set,
            run_profiles::run_secret_delete,
            run_profiles::run_package_info,
            run_profiles::run_package_start
        ])
        .run(tauri::generate_context!())
        .expect("error running Branchdesk");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        sync::atomic::{AtomicU64, Ordering},
        time::{SystemTime, UNIX_EPOCH},
    };

    static NEXT: AtomicU64 = AtomicU64::new(0);

    #[cfg(windows)]
    #[test]
    fn windows_background_process_has_no_console() {
        if std::env::var_os("BRANCHDESK_CONSOLE_TEST_CHILD").is_some() {
            #[link(name = "kernel32")]
            extern "system" {
                fn GetConsoleWindow() -> *mut std::ffi::c_void;
            }
            assert!(unsafe { GetConsoleWindow() }.is_null());
            return;
        }
        let exe = std::env::current_exe().unwrap();
        let output = background_command(exe.to_str().unwrap())
            .args([
                "--exact",
                "tests::windows_background_process_has_no_console",
            ])
            .env("BRANCHDESK_CONSOLE_TEST_CHILD", "1")
            .output()
            .unwrap();
        assert!(output.status.success(), "{:?}", output);
        assert!(String::from_utf8_lossy(&output.stdout).contains("1 passed"));
    }
    struct Fixture {
        dir: PathBuf,
        repo: PathBuf,
    }

    #[test]
    fn light_open_defers_changes_and_history() {
        let f = Fixture::new();
        f.write("file.txt", "base\n"); f.commit("base");
        f.write("file.txt", "modified\n");
        GIT_CALLS.set(0);
        let light = f.call("open_light", None, None).unwrap();
        let calls = GIT_CALLS.get();
        assert_eq!(light["branch"], "main");
        assert_eq!(light["changes"].as_array().unwrap().len(), 0);
        assert_eq!(light["syncStatus"]["state"], "loading");
        assert_eq!(calls, 4); // root, branch, local refs and remotes
        let metadata = f.call("status_metadata", None, None).unwrap();
        assert!(metadata.get("changes").is_none());
        assert_eq!(f.call("status", None, None).unwrap()["changes"][0]["path"], "file.txt");
        git(&f.repo, &["switch", "--detach", "HEAD"]).unwrap();
        assert_eq!(f.call("open_light", None, None).unwrap()["branch"], "");
    }

    #[test]
    fn compare_divergent_revisions_preserves_renames_and_worktree() {
        let f = Fixture::new();
        f.write("file.txt", "original content\n"); f.commit("base");
        let base = revisions::commit(&f.repo, "HEAD").unwrap();
        git(&f.repo, &["switch", "-c", "topic"]).unwrap();
        git(&f.repo, &["mv", "file.txt", "renamed.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "rename"]).unwrap();
        let target = revisions::commit(&f.repo, "HEAD").unwrap();
        git(&f.repo, &["switch", "main"]).unwrap();
        f.write("file.txt", "main change\n"); f.commit("main change");
        let head = revisions::commit(&f.repo, "HEAD").unwrap();
        let files = revisions::files(&f.repo, &target, &base).unwrap();
        assert_eq!(files["files"][0]["oldPath"], "file.txt");
        assert_eq!(files["files"][0]["path"], "renamed.txt");
        let diff = revisions::content_paths(&f.repo, "renamed.txt", "file.txt", &base, &target).unwrap();
        assert_eq!(diff["original"], "original content\n");
        assert_eq!(diff["modified"], "original content\n");
        assert_eq!(revisions::commit(&f.repo, "HEAD").unwrap(), head);
        assert_eq!(fs::read_to_string(f.repo.join("file.txt")).unwrap(), "main change\n");
        assert!(revisions::files(&f.repo, "missing-revision", &base).is_err());
    }

    #[test]
    fn sync_status_distinguishes_tracking_missing_and_detached() {
        let f = Fixture::new();
        f.write("file.txt", "base\n"); f.commit("base");
        assert_eq!(f.call("status", None, None).unwrap()["syncStatus"]["state"], "no_upstream");
        git(&f.repo, &["branch", "tracking"]).unwrap();
        git(&f.repo, &["branch", "--set-upstream-to=tracking", "main"]).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["syncStatus"]["ahead"], 0);
        f.write("file.txt", "next\n"); f.commit("next");
        assert_eq!(f.call("status", None, None).unwrap()["syncStatus"]["ahead"], 1);
        git(&f.repo, &["update-ref", "-d", "refs/heads/tracking"]).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["syncStatus"]["state"], "error");
        git(&f.repo, &["switch", "--detach", "HEAD"]).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["syncStatus"]["state"], "detached");
    }

    #[test]
    fn commit_context_navigates_and_guards_mutations() {
        let f = Fixture::new();
        f.write("file.txt", "one\n"); f.commit("first");
        let first = git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim().to_owned();
        f.write("file.txt", "two\n"); f.commit("second");
        let head = git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim().to_owned();
        assert_eq!(f.call("commit_info", Some(&head), None).unwrap()["parents"], first);
        assert_eq!(f.call("commit_children", Some(&first), None).unwrap()[0]["hash"], head);
        assert_eq!(f.call("commit_tree", Some(&first), None).unwrap()["paths"][0], "file.txt");
        f.write("file.txt", "local\n");
        assert_eq!(f.call("commit_compare", Some(&first), None).unwrap()[0]["path"], "file.txt");
        assert!(f.call("commit_context", Some(&first), Some(r#"{"operation":"checkout"}"#)).is_err());
        git(&f.repo, &["restore", "file.txt"]).unwrap();
        f.call("commit_context", Some(&first), Some(r#"{"operation":"branch","name":"review"}"#)).unwrap();
        f.call("commit_context", Some(&first), Some(r#"{"operation":"tag","name":"review-tag"}"#)).unwrap();
        f.call("commit_context", Some(&first), Some(r#"{"operation":"reset","mode":"keep"}"#)).unwrap();
        assert_eq!(git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim(), first);
        assert_eq!(git(&f.repo, &["rev-parse", &format!("refs/branchdesk/commit-backups/{head}")]).unwrap().trim(), head);
    }

    #[test]
    fn history_search_combines_filters_before_pagination() {
        let f = Fixture::new();
        f.write("file.txt", "original\n");
        f.commit("Older searchable change");
        let first = git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim().to_owned();
        for i in 0..101 {
            git(&f.repo, &["commit", "--allow-empty", "-m", &format!("Later {i}")]).unwrap();
        }
        let query = json!({"reference":"refs/heads/main","text":"searchable","author":"Test User","path":"file.txt","age":"all"}).to_string();
        let rows = f.call("history_search", Some(&query), Some("0")).unwrap();
        assert_eq!(rows.as_array().unwrap().len(), 1);
        assert_eq!(rows[0]["hash"], first);
        let hash_query = json!({"reference":"HEAD","text":&first[..8],"path":"file.txt"}).to_string();
        assert_eq!(f.call("history_search", Some(&hash_query), Some("0")).unwrap()[0]["hash"], first);
        assert!(f.call("history_search", Some(&query), Some("100")).unwrap().as_array().unwrap().is_empty());
        assert!(f.call("history_search", Some(r#"{"path":"../outside"}"#), Some("0")).is_err());
        assert!(f.call("history_search", Some(r#"{"reference":"--all"}"#), Some("0")).is_err());
    }
    impl Fixture {
        fn new() -> Self {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let dir = std::env::temp_dir().join(format!(
                "branchdesk-test-{}-{stamp}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            let repo = dir.join("repo");
            fs::create_dir_all(&repo).unwrap();
            let f = Self { dir, repo };
            git(&f.repo, &["init", "-b", "main"]).unwrap();
            for (key, value) in [
                ("user.name", "Test User"),
                ("user.email", "test@example.invalid"),
                ("commit.gpgsign", "false"),
                ("core.autocrlf", "false"),
                ("core.hooksPath", "disabled-hooks"),
            ] {
                git(&f.repo, &["config", "--local", key, value]).unwrap();
            }
            f
        }
        fn call(
            &self,
            action: &str,
            arg: Option<&str>,
            value: Option<&str>,
        ) -> Result<Value, String> {
            execute(self.repo.to_str().unwrap(), action, arg, value)
        }
        fn write(&self, path: &str, text: &str) {
            fs::write(self.repo.join(path), text).unwrap();
        }
        fn commit(&self, message: &str) {
            self.call("stage", Some("file.txt"), None).unwrap();
            self.call("commit", Some(message), None).unwrap();
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn file_history_follows_renames_and_compares_deleted_revisions() {
        let f = Fixture::new();
        let original = "original [1].txt";
        let renamed = "renamed ñ.txt";
        f.write(original, "line one\nline two\n");
        git(&f.repo, &["add", "--", original]).unwrap();
        git(&f.repo, &["commit", "-m", "original"]).unwrap();
        git(&f.repo, &["mv", "--", original, renamed]).unwrap();
        git(&f.repo, &["commit", "-m", "rename"]).unwrap();
        git(&f.repo, &["rm", "--", renamed]).unwrap();
        git(&f.repo, &["commit", "-m", "delete"]).unwrap();
        let page = f.call("file_history", Some(renamed), Some(r#"{"offset":0}"#)).unwrap();
        let rows = page["entries"].as_array().unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0]["status"], "D");
        assert_eq!(rows[1]["previousPath"], original);
        assert_eq!(rows[2]["path"], original);
        let compare = json!({"selected":{"hash":rows[0]["hash"],"path":renamed},
            "base":{"hash":rows[1]["hash"],"path":renamed},"local":false});
        let result = f.call("file_history_content", Some(renamed), Some(&compare.to_string())).unwrap();
        assert_eq!(result["selectedMissing"], true);
        assert_eq!(result["original"], "line one\nline two\n");
        assert_eq!(result["modified"], "");
        assert!(f.call("file_history", Some("../outside"), Some(r#"{"offset":0}"#)).is_err());
    }

    #[test]
    fn find_in_files_excludes_sensitive_ignored_heavy_and_binary_files() {
        let f = Fixture::new();
        f.write(".gitignore", "excluded.txt\n");
        f.write("file.txt", "first\nñ🌿 Need[le]\n");
        f.write("excluded.txt", "Need[le]\n");
        f.write(".env", "Need[le]\n");
        fs::create_dir(f.repo.join("node_modules")).unwrap();
        f.write("node_modules/hidden.txt", "Need[le]\n");
        fs::write(f.repo.join("binary.txt"), b"\0Need[le]\n").unwrap();
        fs::write(f.repo.join("large.txt"), vec![b'x'; 1024 * 1024 + 1]).unwrap();
        let options = r#"{"regex":false,"filter":".txt"}"#;
        let result = f.call("find_in_files", Some("need[le]"), Some(options)).unwrap();
        let entries = result["entries"].as_array().unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0]["path"], "file.txt");
        assert_eq!(entries[0]["line"], 2);
        assert_eq!(entries[0]["column"], 5);
        assert!(f.call("find_in_files", Some("["), Some(r#"{"regex":true,"filter":""}"#)).is_err());
        let id = "find-in-files-cancelled-test";
        read_cancel::cancel(vec![id.into()]);
        let token = read_cancel::register(id);
        let cancelled = read_cancel::with_token(Some(token), ||
            f.call("find_in_files", Some("needle"), Some(options)));
        read_cancel::finish(id);
        assert_eq!(cancelled.unwrap_err(), "Git read cancelled");
    }

    #[test]
    fn console_records_mutations_and_failures_without_background_reads() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        let canonical_repo = root(f.repo.to_str().unwrap()).unwrap();
        git_console::with_recording(true, || {
            f.call("stage", Some("file.txt"), None).unwrap();
            git(&canonical_repo, &["status", "--short"]).unwrap();
            assert!(git(&canonical_repo, &["add", "--", "missing-file"]).is_err());
            git(&canonical_repo, &["cat-file", "blob", ":file.txt"]).unwrap();
        });
        let repo = canonical_repo.to_string_lossy().to_string();
        let rows: Vec<_> = git_console::git_console_entries().into_iter()
            .filter(|entry| entry.repo == repo).collect();
        assert_eq!(rows.len(), 2);
        assert!(rows[0].success);
        assert!(!rows[1].success);
        assert!(!rows[1].output.is_empty());
        git_console::clear_git_console(repo.clone());
        assert!(!git_console::git_console_entries().iter().any(|entry| entry.repo == repo));
    }

    #[test]
    fn worktree_refresh_uses_fewer_git_processes_than_full_status() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "changed\n");
        GIT_CALLS.set(0);
        let full = f.call("status", None, None).unwrap();
        let full_calls = GIT_CALLS.get();
        GIT_CALLS.set(0);
        let partial = f.call("worktree_status", None, None).unwrap();
        let partial_calls = GIT_CALLS.get();
        assert_eq!(partial["changes"], full["changes"]);
        assert!(partial_calls < full_calls);
        println!("Git processes per refresh: full={full_calls}, worktree={partial_calls}");
    }

    #[test]
    fn clone_creates_missing_directories_and_preserves_existing_destination() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let parent = f.dir.join("missing parent").join("nested");
        let source = git_path(&f.repo);
        let destination = clone_into(source.to_str().unwrap(), &parent, "cloned repo").unwrap();
        assert!(destination.join(".git").is_dir());
        assert_eq!(fs::read_to_string(destination.join("file.txt")).unwrap().trim_end(), "base");
        fs::write(destination.join("keep.txt"), "keep").unwrap();
        assert!(clone_into(source.to_str().unwrap(), &parent, "cloned repo")
            .unwrap_err()
            .contains("already exists"));
        assert_eq!(fs::read_to_string(destination.join("keep.txt")).unwrap(), "keep");
        assert!(clone_into(source.to_str().unwrap(), &parent, "../escape").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn git_paths_remove_windows_verbatim_prefixes() {
        assert_eq!(git_path(Path::new(r"\\?\C:\Users\test\Desktop")), PathBuf::from(r"C:\Users\test\Desktop"));
        assert_eq!(git_path(Path::new(r"\\?\UNC\server\share\folder")), PathBuf::from(r"\\server\share\folder"));
        assert_eq!(git_path(Path::new(r"C:\Users\test")), PathBuf::from(r"C:\Users\test"));
    }

    #[test]
    #[ignore = "manual disposable status benchmark"]
    fn benchmark_status() {
        for (files, refs) in [(10, 2), (3000, 2000)] {
            let f = Fixture::new();
            for i in 0..files {
                f.write(&format!("file-{i}.txt"), "base\n");
            }
            git(&f.repo, &["add", "-A"]).unwrap();
            git(&f.repo, &["commit", "-m", "base"]).unwrap();
            let head = git(&f.repo, &["rev-parse", "HEAD"]).unwrap();
            // Use Git's batch interface so setup does not dominate the run.
            let mut child = background_command("git")
                .arg("-C")
                .arg(&f.repo)
                .args(["update-ref", "--stdin"])
                .stdin(Stdio::piped())
                .spawn()
                .unwrap();
            {
                use std::io::Write;
                let mut input = child.stdin.take().unwrap();
                for i in 0..refs {
                    writeln!(input, "create refs/heads/topic-{i} {}", head.trim()).unwrap();
                }
            }
            assert!(child.wait().unwrap().success());
            for name in ["origin", "other", "third"] {
                git(&f.repo, &["remote", "add", name, "../local.git"]).unwrap();
            }
            f.write("new.txt", "new");
            f.call("status", None, None).unwrap();
            let mut times = vec![];
            for _ in 0..20 {
                GIT_CALLS.set(0);
                let start = std::time::Instant::now();
                let result = f.call("status", None, None).unwrap();
                times.push(start.elapsed().as_micros());
                assert_eq!(result["changes"][0]["path"], "new.txt");
                assert_eq!(result["branches"].as_array().unwrap().len(), refs + 1);
            }
            times.sort();
            println!(
                "files={files} refs={refs} calls={} median_us={} p95_us={}",
                GIT_CALLS.get(),
                (times[9] + times[10]) / 2,
                times[18]
            );
        }
    }

    #[test]
    fn status_tracks_external_changes_and_batches_metadata() {
        let f = Fixture::new();
        let cli = |args: &[&str]| git(&f.repo, args).unwrap().trim().to_string();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
        f.write("file.txt", "base\n");
        f.commit("base");
        cli(&["branch", "tracking"]);
        cli(&["branch", "--set-upstream-to=tracking"]);
        for name in ["origin", "other", "third"] {
            cli(&["remote", "add", name, "../a path.git"]);
        }
        cli(&["remote", "set-url", "--push", "origin", "../push.git"]);
        cli(&["remote", "set-url", "--add", "origin", "../second.git"]);
        f.write("file.txt", "index\n");
        cli(&["add", "file.txt"]);
        f.write("file.txt", "worktree\n");
        f.write("new.txt", "untracked");
        GIT_CALLS.set(0);
        let status = f.call("status", None, None).unwrap();
        let count = GIT_CALLS.get();
        assert_eq!(status["branch"], cli(&["branch", "--show-current"]));
        assert_eq!(status["aheadBehind"], "0\t0");
        assert_eq!(status["remotes"], json!(["origin", "other", "third"]));
        assert_eq!(
            status["remoteDetails"][0]["url"],
            cli(&["remote", "get-url", "origin"])
        );
        let porcelain = status["changes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| {
                format!(
                    "{}{} {}",
                    c["index"].as_str().unwrap(),
                    c["work"].as_str().unwrap(),
                    c["path"].as_str().unwrap()
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        assert_eq!(
            porcelain,
            cli(&["status", "--porcelain=v1", "--untracked-files=all"])
        );
        cli(&["commit", "-m", "external"]);
        cli(&["remote", "set-url", "other", "../new.git"]);
        cli(&["branch", "external"]);
        let next = f.call("status", None, None).unwrap();
        assert_eq!(next["remoteDetails"][1]["url"], "../new.git");
        assert_eq!(
            next["aheadBehind"],
            cli(&["rev-list", "--left-right", "--count", "HEAD...@{upstream}"])
        );
        assert_ne!(next["historyKey"], status["historyKey"]);
        assert!(next["branches"]
            .as_array()
            .unwrap()
            .contains(&json!("external")));
        cli(&["switch", "--detach", "HEAD"]);
        let detached = f.call("status", None, None).unwrap();
        assert_eq!(detached["branch"], "");
        assert_eq!(detached["aheadBehind"], "");
        assert!(count <= 6, "status launched {count} Git commands");
    }

    #[test]
    fn status_keeps_linked_worktrees_and_upstreams_separate() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let other = f.dir.join("other");
        let path = other.to_str().unwrap();
        git(&f.repo, &["worktree", "add", "-b", "topic", path]).unwrap();
        git(&other, &["branch", "--set-upstream-to=main"]).unwrap();
        f.write("file.txt", "external\n");
        f.commit("ahead");
        fs::write(other.join("new.txt"), "other").unwrap();
        let dir = git(&other, &["rev-parse", "--absolute-git-dir"]).unwrap();
        fs::write(
            Path::new(dir.trim()).join("MERGE_HEAD"),
            git(&other, &["rev-parse", "HEAD"]).unwrap(),
        )
        .unwrap();
        let status = execute(path, "status", None, None).unwrap();
        assert_eq!(status["inProgress"], "merge");
        assert_eq!(status["branch"], "topic");
        assert_eq!(status["aheadBehind"], "0\t1");
        assert_eq!(status["changes"][0]["path"], "new.txt");
        let main = f.call("status", None, None).unwrap();
        assert_eq!(main["inProgress"], "");
        assert_eq!(main["branch"], "main");
        assert_eq!(main["aheadBehind"], "");
        assert_eq!(main["changes"], json!([]));
    }

    #[test]
    fn previews_limit_worktree_index_and_revision_content() {
        let f = Fixture::new();
        f.write("file.txt", "small");
        f.commit("base");
        f.write("large.txt", "small");
        f.call("stage", Some("large.txt"), None).unwrap();
        f.call("commit", Some("add large file"), None).unwrap();
        fs::write(f.repo.join("large.txt"), vec![b'x'; blob_preview::MAX_PREVIEW_BYTES + 1]).unwrap();
        let work = f.call("content", Some("large.txt"), Some("work")).unwrap();
        assert_eq!(work["tooLarge"], true);
        assert_eq!(work["modified"], "");
        assert!(f.call("partial_diff", Some("large.txt"), Some("work")).is_err());
        f.call("stage", Some("large.txt"), None).unwrap();
        assert!(f.call("partial_diff", Some("large.txt"), Some("staged")).is_err());
        assert_eq!(f.call("content", Some("large.txt"), Some("staged")).unwrap()["tooLarge"], true);
        f.call("commit", Some("large"), None).unwrap();
        assert_eq!(revisions::content(&f.repo, "large.txt", "", "HEAD").unwrap()["tooLarge"], true);
        fs::write(f.repo.join("binary.dat"), [1, 0, 2]).unwrap();
        assert_eq!(f.call("content", Some("binary.dat"), Some("work")).unwrap()["binary"], true);
    }

    #[test]
    fn first_parent_history_omits_merged_side_commits() {
        let f = Fixture::new();
        f.write("file.txt", "base\n"); f.commit("base");
        git(&f.repo, &["switch", "-c", "side"]).unwrap();
        f.write("side.txt", "side\n");
        git(&f.repo, &["add", "side.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "side commit"]).unwrap();
        let side = revisions::commit(&f.repo, "HEAD").unwrap();
        git(&f.repo, &["switch", "main"]).unwrap();
        f.write("file.txt", "main\n"); f.commit("main commit");
        git(&f.repo, &["merge", "--no-ff", "-m", "merge", "side"]).unwrap();
        let full = history_page::search(&f.repo, r#"{"reference":"HEAD"}"#, "0").unwrap();
        let first = history_page::search(&f.repo, r#"{"reference":"HEAD","firstParent":true}"#, "0").unwrap();
        assert!(full.as_array().unwrap().iter().any(|c|c["hash"] == side));
        assert!(!first.as_array().unwrap().iter().any(|c|c["hash"] == side));
        assert_eq!(first[0]["subject"], "merge");
    }

    #[test]
    fn history_pages_match_git_order_and_reject_invalid_offsets() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "next\n");
        f.commit("next");
        let first = f.call("log", None, None).unwrap();
        let second = f.call("log_page", Some("1"), None).unwrap();
        assert_eq!(second.as_array().unwrap().len(), 1);
        assert_eq!(second[0], first[1]);
        assert!(f.call("log_page", Some("-1"), None).is_err());
        assert!(f.call("log_page", Some("1000001"), None).is_err());
    }

    #[test]
    fn history_key_changes_only_when_refs_change() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let key = f.call("status", None, None).unwrap()["historyKey"].clone();
        f.write("file.txt", "edited\n");
        assert_eq!(f.call("status", None, None).unwrap()["historyKey"], key);
        f.commit("edit");
        let next = f.call("status", None, None).unwrap()["historyKey"].clone();
        assert_ne!(next, key);
        git(&f.repo, &["switch", "--detach", "HEAD"]).unwrap();
        let detached = f.call("status", None, None).unwrap()["historyKey"].clone();
        git(&f.repo, &["switch", "--detach", "HEAD^"]).unwrap();
        assert_ne!(
            f.call("status", None, None).unwrap()["historyKey"],
            detached
        );
    }

    #[test]
    fn stale_single_file_stage_cannot_add_a_replacement_directory() {
        let f = Fixture::new();
        f.write("file.txt", "original\n");
        f.commit("base");
        fs::remove_file(f.repo.join("file.txt")).unwrap();
        fs::create_dir(f.repo.join("file.txt")).unwrap();
        f.write("file.txt/child", "unrelated\n");
        assert!(f.call("stage", Some("file.txt"), None).is_err());
        assert_eq!(git(&f.repo, &["ls-files"]).unwrap(), "file.txt\n");
    }

    #[test]
    fn single_file_stage_and_unstage_are_literal() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("[ab].txt", "selected\n");
        f.write("a.txt", "unrelated\n");
        f.call("stage", Some("[ab].txt"), None).unwrap();
        let staged = || git(&f.repo, &["diff", "--cached", "--name-only"]).unwrap();
        assert_eq!(staged(), "[ab].txt\n");
        git(&f.repo, &["add", "--", "a.txt"]).unwrap();
        f.call("unstage", Some("[ab].txt"), None).unwrap();
        assert_eq!(staged(), "a.txt\n");
        assert_eq!(
            fs::read_to_string(f.repo.join("[ab].txt")).unwrap(),
            "selected\n"
        );
    }

    #[test]
    fn stale_single_file_actions_cannot_clear_unmerged_stages() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        f.write("file.txt", "other\n");
        f.commit("other");
        f.call("switch", Some("main"), None).unwrap();
        f.write("file.txt", "ours\n");
        f.commit("ours");
        assert!(f.call("merge", Some("feature"), None).is_err());
        let stages = || git(&f.repo, &["ls-files", "-u"]).unwrap();
        let before = stages();
        assert_eq!(before.lines().count(), 3);
        let contents = fs::read(f.repo.join("file.txt")).unwrap();
        for action in ["stage", "unstage", "stage_all", "unstage_all"] {
            assert!(f.call(action, Some("file.txt"), None).is_err(), "{action}");
            assert_eq!(stages(), before);
            assert_eq!(fs::read(f.repo.join("file.txt")).unwrap(), contents);
        }
    }

    #[test]
    fn stage_and_unstage_all_preserve_worktree() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "edited\n");
        f.write("new.txt", "new\n");
        f.call("stage_all", None, None).unwrap();
        let staged = f.call("status", None, None).unwrap();
        assert_eq!(staged["changes"][0]["index"], "M");
        assert_eq!(staged["changes"][1]["index"], "A");
        f.call("unstage_all", None, None).unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "edited\n"
        );
        assert_eq!(fs::read_to_string(f.repo.join("new.txt")).unwrap(), "new\n");
        let state = f.call("status", None, None).unwrap();
        assert_eq!(state["changes"][0]["index"], " ");
        assert_eq!(state["changes"][1]["index"], "?");
    }

    #[test]
    fn initial_index_and_worktree() {
        let f = Fixture::new();
        f.write("file.txt", "first\n");
        let s = f.call("status", None, None).unwrap();
        assert_eq!(s["changes"][0]["index"], "?");
        f.call("stage", Some("file.txt"), None).unwrap();
        f.write("file.txt", "second\n");
        let s = f.call("status", None, None).unwrap();
        assert_eq!(s["changes"][0]["index"], "A");
        assert_eq!(s["changes"][0]["work"], "M");
        let diff = f.call("content", Some("file.txt"), Some("work")).unwrap();
        assert_eq!(diff["original"], "first\n");
        assert_eq!(diff["modified"], "second\n");
        f.call("unstage", Some("file.txt"), None).unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "second\n"
        );
        assert_eq!(
            f.call("status", None, None).unwrap()["changes"][0]["index"],
            "?"
        );
        assert!(f.call("commit", Some("  "), None).is_err());
    }

    #[test]
    fn branch_info_identifies_the_worktree_using_a_branch() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let linked = f.dir.join("linked");
        git(&f.repo, &["worktree", "add", "-b", "topic", linked.to_str().unwrap()]).unwrap();
        fs::write(linked.join("local.txt"), "keep").unwrap();
        git(&f.repo, &["branch", "free"]).unwrap();
        let topic = f.call("branch_info", Some("topic"), None).unwrap();
        assert_eq!(topic["current"], false);
        assert_eq!(topic["checkedOut"], true);
        assert_eq!(Path::new(topic["worktreePath"].as_str().unwrap()), linked);
        let free = f.call("branch_info", Some("free"), None).unwrap();
        assert_eq!(free["checkedOut"], false);
        assert!(free["worktreePath"].is_null());
        let opened = f.call("open_worktree", topic["worktreePath"].as_str(), None).unwrap();
        assert_eq!(opened["branch"], "topic");
        assert_eq!(fs::read_to_string(linked.join("local.txt")).unwrap(), "keep");
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
    }

    #[test]
    fn branch_context_actions_use_validated_refs_and_preserve_history() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let call = |action: &str, name: &str, value: &str| f.call(action, Some(name), Some(value));
        call("branch_create", "topic", "main").unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
        assert!(call("branch_create", "../escape", "main").is_err());
        assert!(call("branch_rename", "topic", "-bad").is_err());
        call("branch_rename", "topic", "feature/topic").unwrap();
        assert!(call("branch_delete", "main", "").is_err());
        let logs = call("branch_log", "feature/topic", "0").unwrap();
        assert_eq!(logs[0]["subject"], "base");
        assert!(call("branch_log", "feature/topic", "--all").is_err());
        git(&f.repo, &["update-ref", "refs/remotes/origin/topic", "HEAD"]).unwrap();
        let remotes = call("remote_list", "", "").unwrap();
        assert_eq!(remotes[0], "origin/topic");
        let remote_log = call("remote_log", "origin/topic", "0").unwrap();
        assert_eq!(remote_log[0]["subject"], "base");
        assert!(call("remote_log", "--all", "0").is_err());
        let bare = f.dir.join("remote.git");
        git(&f.dir, &["init", "--bare", bare.to_str().unwrap()]).unwrap();
        git(&f.repo, &["remote", "add", "origin", bare.to_str().unwrap()]).unwrap();
        let push = json!({"remote":"origin","destination":"feature/topic","setUpstream":true}).to_string();
        call("branch_push", "feature/topic", &push).unwrap();
        let info = call("branch_info", "feature/topic", "").unwrap();
        assert_eq!(info["upstream"], "refs/remotes/origin/feature/topic");
        assert_eq!(info["remote"], "origin");
        assert!(call("branch_pull", "feature/topic", "").is_err());
        call("branch_fetch", "feature/topic", &push).unwrap();
        git(&f.repo, &["switch", "feature/topic"]).unwrap();
        call("branch_pull", "feature/topic", "").unwrap();
        git(&f.repo, &["switch", "main"]).unwrap();
        call("branch_upstream", "feature/topic", "").unwrap();
        call("branch_upstream", "feature/topic", "refs/remotes/origin/feature/topic").unwrap();
        assert!(call("branch_upstream", "feature/topic", "refs/heads/main").is_err());
        let bad = json!({"remote":"--all","destination":"x"}).to_string();
        assert!(call("branch_push", "feature/topic", &bad).is_err());
        call("branch_delete", "feature/topic", "").unwrap();
        let delete = json!({"remote":"origin","destination":"feature/topic"}).to_string();
        // Remote deletion requires an existing local branch as its source context.
        call("branch_remote_delete", "main", &delete).unwrap();
    }

    #[test]
    fn branch_context_rewrites_require_clean_tree_and_save_recovery_refs() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        git(&f.repo, &["branch", "base"]).unwrap();
        f.write("file.txt", "next\n");
        f.commit("next");
        let head = git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim().to_owned();
        f.write("untracked.txt", "keep");
        assert!(f.call("branch_reset", Some("base"), None).is_err());
        assert_eq!(fs::read_to_string(f.repo.join("untracked.txt")).unwrap(), "keep");
        git(&f.repo, &["add", "untracked.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "untracked"]).unwrap();
        let latest = git(&f.repo, &["rev-parse", "HEAD"]).unwrap().trim().to_owned();
        f.call("branch_reset", Some("base"), None).unwrap();
        assert_eq!(git(&f.repo, &["rev-parse", &format!("refs/branchdesk/branch-backups/{latest}")]).unwrap().trim(), latest);
        assert!(revisions::commit(&f.repo, &head).is_ok());
    }

    #[test]
    fn branch_context_switch_and_integrate_protect_published_commits() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        git(&f.repo, &["switch", "-c", "topic"]).unwrap();
        f.write("topic.txt", "topic\n");
        git(&f.repo, &["add", "topic.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "topic"]).unwrap();
        let topic = revisions::commit(&f.repo, "HEAD").unwrap();
        git(&f.repo, &["update-ref", "refs/remotes/origin/topic", &topic]).unwrap();
        git(&f.repo, &["switch", "main"]).unwrap();
        f.write("file.txt", "main\n");
        f.commit("main");
        assert!(f.call("branch_rebase_onto_current", Some("topic"), None).is_err());
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
        f.call("branch_rebase_onto_current", Some("topic"), Some("allow-published")).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "topic");
        assert_eq!(git(&f.repo, &["rev-parse", &format!("refs/branchdesk/branch-backups/{topic}")]).unwrap().trim(), topic);
        git(&f.repo, &["switch", "main"]).unwrap();
        f.call("branch_merge_current", Some("topic"), None).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "topic");
        assert!(f.repo.join("topic.txt").exists());
        assert_eq!(fs::read_to_string(f.repo.join("file.txt")).unwrap(), "main\n");
    }

    #[test]
    fn branches_history_and_renames() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("initial");
        f.call("branch", Some("feature"), None).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "feature");
        git(&f.repo, &["mv", "file.txt", "renamed.txt"]).unwrap();
        let s = f.call("status", None, None).unwrap();
        assert_eq!(s["changes"][0]["path"], "renamed.txt");
        assert_eq!(s["changes"][0]["old"], "file.txt");
        f.call("commit", Some("rename"), None).unwrap();
        assert_eq!(
            f.call("log", None, None).unwrap().as_array().unwrap().len(),
            2
        );
        f.call("switch", Some("main"), None).unwrap();
        assert!(f.call("switch", Some("missing"), None).is_err());
    }

    #[test]
    fn multiple_add_add_conflicts_preserve_external_edits_and_abort() {
        let f=Fixture::new();f.write("file.txt","base\n");f.commit("base");
        f.call("branch",Some("feature"),None).unwrap();
        f.write("added [1].txt","feature one\n");f.write("added 2.txt","feature two\n");
        git(&f.repo,&["add","-A"]).unwrap();git(&f.repo,&["commit","-m","feature additions"]).unwrap();
        f.call("switch",Some("main"),None).unwrap();
        f.write("added [1].txt","main one\n");f.write("added 2.txt","main two\n");
        git(&f.repo,&["add","-A"]).unwrap();git(&f.repo,&["commit","-m","main additions"]).unwrap();
        let head=git(&f.repo,&["rev-parse","HEAD"]).unwrap();
        assert!(f.call("merge",Some("feature"),None).is_err());
        let first=f.call("conflict",Some("added [1].txt"),None).unwrap();
        let second=f.call("conflict",Some("added 2.txt"),None).unwrap();
        assert_eq!(first["kind"],"add-add");assert_eq!(second["kind"],"add-add");
        assert!(first["base"].is_null());
        f.write("added 2.txt","external edit\n");
        let stale=json!({"snapshot":second["snapshot"],"choice":"theirs"}).to_string();
        assert!(f.call("resolve",Some("added 2.txt"),Some(&stale)).is_err());
        assert_eq!(fs::read_to_string(f.repo.join("added 2.txt")).unwrap(),"external edit\n");
        let resolve=json!({"snapshot":first["snapshot"],"choice":"theirs"}).to_string();
        f.call("resolve",Some("added [1].txt"),Some(&resolve)).unwrap();
        assert_eq!(git(&f.repo,&["show",":added [1].txt"]).unwrap(),"feature one\n");
        assert_eq!(git(&f.repo,&["ls-files","-u","--","added 2.txt"]).unwrap().is_empty(),false);
        // Restore the conflicted file before aborting, as Git requires for an external edit.
        git(&f.repo,&["checkout","--conflict=merge","--","added 2.txt"]).unwrap();
        f.call("abort",None,None).unwrap();
        assert_eq!(git(&f.repo,&["rev-parse","HEAD"]).unwrap(),head);
        assert!(git(&f.repo,&["status","--porcelain"]).unwrap().is_empty());
        assert_eq!(fs::read_to_string(f.repo.join("added [1].txt")).unwrap(),"main one\n");
    }
    #[test]
    fn merge_conflict_rejects_stale_result_and_stages_resolution() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        f.write("file.txt", "feature\n");
        f.commit("feature");
        f.call("switch", Some("main"), None).unwrap();
        f.write("file.txt", "main\n");
        f.commit("main");
        assert!(f.call("merge", Some("feature"), None).is_err());
        assert_eq!(
            f.call("status", None, None).unwrap()["changes"][0]["conflict"],
            true
        );
        let c = f.call("conflict", Some("file.txt"), None).unwrap();
        assert_eq!(c["base"], "base\n");
        assert_eq!(c["ours"], "main\n");
        assert_eq!(c["theirs"], "feature\n");
        let expected = c["current"].as_str().unwrap();
        f.write("file.txt", "external edit\n");
        let stale = json!({"expected":expected,"result":"merged\n"}).to_string();
        assert!(f.call("resolve", Some("file.txt"), Some(&stale)).is_err());
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "external edit\n"
        );
        let payload = json!({"expected":"external edit\n","result":"merged\n"}).to_string();
        f.call("resolve", Some("file.txt"), Some(&payload)).unwrap();
        let state = f.call("status", None, None).unwrap();
        assert_eq!(state["changes"][0]["conflict"], false);
        assert_eq!(state["changes"][0]["index"], "M");
        f.call("commit", Some("merge"), None).unwrap();
    }

    #[test]
    fn workspace_pull_skips_dirty_and_diverged_and_fast_forwards_clean() {
        let f = Fixture::new();
        f.write("file.txt", "one\n");
        f.commit("one");
        let path = f.repo.to_str().unwrap();
        assert_eq!(execute(path, "workspace_pull", None, None).unwrap()["state"], "skipped");
        let remote = f.dir.join("remote.git");
        fs::create_dir_all(&remote).unwrap();
        git(&remote, &["init", "--bare", "-b", "main"]).unwrap();
        git(&f.repo, &["remote", "add", "origin", remote.to_str().unwrap()]).unwrap();
        git(&f.repo, &["push", "-u", "origin", "main"]).unwrap();
        let clone = f.dir.join("clone");
        git(&f.dir, &["clone", remote.to_str().unwrap(), clone.to_str().unwrap()]).unwrap();
        let clone_path = clone.to_str().unwrap();
        f.write("file.txt", "two\n");
        f.commit("two");
        git(&f.repo, &["push"]).unwrap();
        fs::write(clone.join("local.txt"), "unsaved").unwrap();
        let result = execute(clone_path, "workspace_pull", None, None).unwrap();
        assert_eq!(result["state"], "skipped");
        assert!(result["reason"].as_str().unwrap().contains("dirty"));
        assert_eq!(fs::read_to_string(clone.join("file.txt")).unwrap().replace("\r\n", "\n"), "one\n");
        fs::remove_file(clone.join("local.txt")).unwrap();
        assert_eq!(execute(clone_path, "workspace_pull", None, None).unwrap()["state"], "completed");
        assert_eq!(fs::read_to_string(clone.join("file.txt")).unwrap().replace("\r\n", "\n"), "two\n");
        git(&clone, &["config", "user.name", "Test User"]).unwrap();
        git(&clone, &["config", "user.email", "test@example.invalid"]).unwrap();
        git(&clone, &["config", "commit.gpgsign", "false"]).unwrap();
        git(&clone, &["config", "core.hooksPath", "disabled-hooks"]).unwrap();
        fs::write(clone.join("local.txt"), "local").unwrap();
        git(&clone, &["add", "local.txt"]).unwrap();
        git(&clone, &["commit", "-m", "local"]).unwrap();
        f.write("file.txt", "three\n");
        f.commit("three");
        git(&f.repo, &["push"]).unwrap();
        let result = execute(clone_path, "workspace_pull", None, None).unwrap();
        assert_eq!(result["state"], "skipped");
        assert!(result["reason"].as_str().unwrap().contains("diverged"));
        assert_eq!(fs::read_to_string(clone.join("file.txt")).unwrap().replace("\r\n", "\n"), "two\n");
    }

    #[test]
    fn remote_fetch_only_prunes_the_selected_remote() {
        let f=Fixture::new();
        f.write("file.txt","base\n");f.commit("base");
        let remote=f.dir.join("remote.git");fs::create_dir_all(&remote).unwrap();
        git(&remote,&["init","--bare","-b","main"]).unwrap();
        for name in ["origin","backup"] {
            git(&f.repo,&["remote","add",name,remote.to_str().unwrap()]).unwrap();
        }
        git(&f.repo,&["push","origin","main"]).unwrap();
        let hash=git(&f.repo,&["rev-parse","HEAD"]).unwrap();
        for name in ["origin","backup"] {
            git(&f.repo,&["update-ref",&format!("refs/remotes/{name}/stale"),hash.trim()]).unwrap();
        }
        f.call("remote_fetch",Some("origin"),None).unwrap();
        assert!(git(&f.repo,&["show-ref","--verify","refs/remotes/origin/stale"]).is_err());
        assert!(git(&f.repo,&["show-ref","--verify","refs/remotes/backup/stale"]).is_ok());
        assert!(f.call("remote_fetch",Some("missing"),None).is_err());
    }
    #[test]
    fn local_remote_fetch_push_and_pull() {
        let f = Fixture::new();
        let remote = f.dir.join("remote.git");
        fs::create_dir_all(&remote).unwrap();
        git(&remote, &["init", "--bare", "-b", "main"]).unwrap();
        git(
            &f.repo,
            &["remote", "add", "origin", remote.to_str().unwrap()],
        )
        .unwrap();
        f.write("file.txt", "one\n");
        f.commit("one");
        git(&f.repo, &["push", "-u", "origin", "main"]).unwrap();
        f.write("file.txt", "two\n");
        f.commit("two");
        f.call("push", None, None).unwrap();
        f.call("fetch", None, None).unwrap();
        f.call("pull", None, None).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["aheadBehind"], "0\t0");
    }

    #[test]
    fn unicode_paths_deletions_and_detached_head() {
        let f = Fixture::new();
        let name = "café notes.txt";
        f.write(name, "hello\n");
        f.call("stage", Some(name), None).unwrap();
        f.call("commit", Some("unicode"), None).unwrap();
        fs::remove_file(f.repo.join(name)).unwrap();
        let state = f.call("status", None, None).unwrap();
        assert_eq!(state["changes"][0]["path"], name);
        assert_eq!(state["changes"][0]["work"], "D");
        let diff = f.call("content", Some(name), Some("work")).unwrap();
        assert_eq!(diff["original"], "hello\n");
        assert_eq!(diff["modified"], "");
        f.call("stage", Some(name), None).unwrap();
        f.call("commit", Some("delete"), None).unwrap();
        git(&f.repo, &["switch", "--detach", "HEAD"]).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "");
    }

    #[test]
    fn missing_remote_and_invalid_branch_report_errors() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        assert!(f.call("push", None, None).is_err());
        assert!(f.call("pull", None, None).is_err());
        assert!(f.call("branch", Some("bad branch name"), None).is_err());
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
    }

    #[test]
    fn remote_configuration_and_url_validation() {
        let f = Fixture::new();
        let url = "https://github.com/example/project.git";
        execute(
            f.repo.to_str().unwrap(),
            "remote_add",
            Some("origin"),
            Some(url),
        )
        .unwrap();
        let status = f.call("status", None, None).unwrap();
        assert_eq!(status["remoteDetails"][0]["name"], "origin");
        assert_eq!(status["remoteDetails"][0]["url"], url);
        assert!(valid_remote_url("git@github.com:example/project.git"));
        assert!(valid_remote_url("ssh://git@example.com/team/project.git"));
        for bad in [
            "",
            "--upload-pack=bad",
            "ext::command",
            "file:///tmp/repo",
            "git@host::command",
            "https://host/\ncommand",
        ] {
            assert!(!valid_remote_url(bad), "{bad}");
        }
        assert!(execute(
            f.repo.to_str().unwrap(),
            "remote_add",
            Some("other"),
            Some("ext::command")
        )
        .is_err());
        assert!(f.call("remote_set_url", Some("missing"), Some(url)).is_err());
        assert!(f.call("remote_set_url", Some("origin"), Some("ext::command")).is_err());
        let updated = "https://gitlab.com/example/project.git";
        f.call("remote_set_url", Some("origin"), Some(updated)).unwrap();
        assert_eq!(f.call("status", None, None).unwrap()["remoteDetails"][0]["url"], updated);
        f.call("remote_remove", Some("origin"), None).unwrap();
        assert!(f.call("remote_remove", Some("origin"), None).is_err());
        assert!(f.call("status", None, None).unwrap()["remotes"].as_array().unwrap().is_empty());
    }
    #[test]
    fn invalid_paths_and_unknown_actions_are_rejected() {
        let f = Fixture::new();
        assert!(checked_file(&f.repo, "../outside").is_err());
        assert!(f.call("content", Some("../outside"), None).is_err());
        assert!(f.call("resolve", Some("../outside"), Some("{}")).is_err());
        assert!(f.call("unknown", None, None).is_err());
    }
    #[test]
    fn inspect_root_commit_and_compare_branches() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("root");
        let root = revisions::files(&f.repo, "HEAD", "").unwrap();
        assert_eq!(root["base"], "");
        assert_eq!(root["files"][0]["path"], "file.txt");
        let root_hash = root["target"].as_str().unwrap();
        let initial = revisions::content(&f.repo, "file.txt", "", root_hash).unwrap();
        assert_eq!(initial["original"], "");
        assert_eq!(initial["modified"], "base\n");
        f.call("branch", Some("feature"), None).unwrap();
        f.write("file.txt", "feature\n");
        f.commit("feature");
        let comparison = revisions::files(&f.repo, "feature", "main").unwrap();
        let diff = revisions::content(
            &f.repo,
            "file.txt",
            comparison["base"].as_str().unwrap(),
            comparison["target"].as_str().unwrap(),
        )
        .unwrap();
        assert_eq!(diff["original"], "base\n");
        assert_eq!(diff["modified"], "feature\n");
        assert!(revisions::files(&f.repo, "missing", "").is_err());
        assert!(revisions::content(&f.repo, "../outside", "", root_hash).is_err());
    }
    #[test]
    fn stage_and_unstage_selected_lines_and_reject_stale_patch() {
        let f = Fixture::new();
        f.write("file.txt", "one\ntwo\nthree\nfour\n");
        f.commit("base");
        f.write("file.txt", "ONE\ntwo\nTHREE\nfour\n");
        let patch = partial::diff(&f.repo, "file.txt", false).unwrap();
        let indices: Vec<usize> = patch
            .split('\n')
            .enumerate()
            .filter(|(_, l)| *l == "-one" || *l == "+ONE")
            .map(|(i, _)| i)
            .collect();
        partial::apply(
            &f.repo,
            "file.txt",
            json!({"staged":false,"expected":patch,"lines":indices}),
        )
        .unwrap();
        assert_eq!(
            git(&f.repo, &["show", ":file.txt"]).unwrap(),
            "ONE\ntwo\nthree\nfour\n"
        );
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "ONE\ntwo\nTHREE\nfour\n"
        );
        assert!(partial::apply(
            &f.repo,
            "file.txt",
            json!({"staged":false,"expected":patch,"lines":[1]})
        )
        .is_err());
        let reverse = partial::diff(&f.repo, "file.txt", true).unwrap();
        let indices: Vec<usize> = reverse
            .split('\n')
            .enumerate()
            .filter(|(_, l)| *l == "-ONE" || *l == "+one")
            .map(|(i, _)| i)
            .collect();
        partial::apply(
            &f.repo,
            "file.txt",
            json!({"staged":true,"expected":reverse,"lines":indices}),
        )
        .unwrap();
        assert_eq!(
            git(&f.repo, &["show", ":file.txt"]).unwrap(),
            "one\ntwo\nthree\nfour\n"
        );
    }
    #[test]
    fn partial_staging_uses_real_hunks_for_sparse_and_dense_edits() {
        for (size, dense) in [(50_000, false), (1_000, true)] {
            let f = Fixture::new();
            let base = (0..size).map(|i| format!("line {i}\n")).collect::<String>();
            let changed = (0..size)
                .map(|i| {
                    if i == 10 || i == size - 10 || (dense && i % 2 == 0) {
                        format!("edit {i}\n")
                    } else {
                        format!("line {i}\n")
                    }
                })
                .collect::<String>();
            f.write("file.txt", &base);
            f.commit("base");
            f.write("file.txt", &changed);
            let patch = partial::diff(&f.repo, "file.txt", false).unwrap();
            let lines: Vec<_> = patch
                .lines()
                .enumerate()
                .filter(|(_, line)| matches!(*line, "-line 10" | "+edit 10"))
                .map(|(i, _)| i)
                .collect();
            assert_eq!(lines.len(), 2);
            let selection = json!({"staged":false,"expected":patch,"lines":lines});
            partial::apply(&f.repo, "file.txt", selection.clone()).unwrap();
            assert!(partial::apply(&f.repo, "file.txt", selection).is_err());
            assert_eq!(
                git(&f.repo, &["show", ":file.txt"]).unwrap(),
                base.replace("line 10\n", "edit 10\n")
            );
            let reverse = partial::diff(&f.repo, "file.txt", true).unwrap();
            let undo: Vec<_> = reverse
                .lines()
                .enumerate()
                .filter(|(_, line)| matches!(*line, "-edit 10" | "+line 10"))
                .map(|(i, _)| i)
                .collect();
            assert_eq!(undo.len(), 2);
            let selection = json!({"staged":true,"expected":reverse,"lines":undo});
            partial::apply(&f.repo, "file.txt", selection.clone()).unwrap();
            assert!(partial::apply(&f.repo, "file.txt", selection).is_err());
            assert_eq!(git(&f.repo, &["show", ":file.txt"]).unwrap(), base);
            assert_eq!(
                fs::read_to_string(f.repo.join("file.txt")).unwrap(),
                changed
            );
        }
    }
    #[test]
    fn partial_staging_handles_separate_hunks_and_missing_final_newline() {
        let f = Fixture::new();
        let base = (1..=30).map(|n| format!("line {n}\n")).collect::<String>() + "end";
        f.write("file.txt", &base);
        f.commit("base");
        let changed = base
            .replace("line 2\n", "changed 2\n")
            .replace("end", "changed end");
        f.write("file.txt", &changed);
        let patch = partial::diff(&f.repo, "file.txt", false).unwrap();
        let selected: Vec<usize> = patch
            .split('\n')
            .enumerate()
            .filter(|(_, l)| *l == "-end" || *l == "+changed end")
            .map(|(i, _)| i)
            .collect();
        partial::apply(
            &f.repo,
            "file.txt",
            json!({"staged":false,"expected":patch,"lines":selected}),
        )
        .unwrap();
        assert_eq!(
            git(&f.repo, &["show", ":file.txt"]).unwrap(),
            base.replace("end", "changed end")
        );
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            changed
        );
    }
    #[test]
    fn media_review_reads_bounded_worktree_and_revision_files() {
        let f=Fixture::new();
        f.write("document.pdf","%PDF-1.7\noriginal\n%%EOF");
        git(&f.repo,&["add","document.pdf"]).unwrap();
        git(&f.repo,&["commit","-m","document"]).unwrap();
        f.write("document.pdf","%PDF-1.7\nupdated\n%%EOF");
        let local=media_review::preview(&f.repo,"document.pdf","{}").unwrap();
        let old=media_review::preview(&f.repo,"document.pdf",r#"{"revision":"HEAD"}"#).unwrap();
        assert_eq!(local["mime"],"application/pdf");
        assert_ne!(local["data"],old["data"]);
        f.write("broken.pdf","%PDF-1.7");
        assert!(media_review::preview(&f.repo,"broken.pdf","{}").is_err());
        assert!(media_review::preview(&f.repo,"../document.pdf","{}").is_err());
        assert!(media_review::preview(&f.repo,".env","{}").is_err());
    }
    #[test]
    fn worktree_from_exact_revision_preserves_existing_work() {
        let f=Fixture::new();
        f.write("file.txt","base\n");f.commit("base");
        let hash=revisions::commit(&f.repo,"HEAD").unwrap();
        f.write("file.txt","local changes\n");
        let target=f.dir.join("new worktree");
        let payload=json!({"branch":"feature/new","commit":hash,"checkout":false}).to_string();
        repo_tools::create_worktree(&f.repo,target.to_str().unwrap(),&payload).unwrap();
        assert!(!target.join("file.txt").exists());
        assert_eq!(fs::read_to_string(f.repo.join("file.txt")).unwrap(),"local changes\n");
        assert!(repo_tools::create_worktree(&f.repo,target.to_str().unwrap(),&payload).is_err());
        let second=f.dir.join("second worktree");
        let duplicate=json!({"branch":"feature/new","commit":hash,"checkout":true}).to_string();
        assert!(repo_tools::create_worktree(&f.repo,second.to_str().unwrap(),&duplicate).is_err());
        assert!(!second.exists());
    }
    #[test]
    fn shelf_selected_changes_preserves_index_and_recovers_without_dropping_copy() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "changed\n");
        git(&f.repo, &["add", "file.txt"]).unwrap();
        f.write("extra.txt", "untracked\n");
        let input = json!({"files":[{"path":"file.txt"},{"path":"extra.txt"}]});
        let preview = shelves::action(&f.repo, "shelf_preview", input).unwrap();
        let files = preview["files"].as_array().unwrap().iter().map(|p|
            json!({"path":p["path"],"expected":p["patch"]})).collect::<Vec<_>>();
        let saved = shelves::action(&f.repo, "shelf_save", json!({"name":"work","files":files})).unwrap();
        assert_eq!(git(&f.repo, &["show", ":file.txt"]).unwrap(), "changed\n");
        assert!(f.repo.join("extra.txt").exists());
        assert!(shelves::action(&f.repo, "shelf_save", json!({"name":"stale","files":[{"path":"file.txt","expected":"old"}]})).is_err());
        git(&f.repo, &["reset", "--hard", "HEAD"]).unwrap();
        fs::remove_file(f.repo.join("extra.txt")).unwrap();
        let restore = json!({"id":saved["id"],"files":[{"path":"extra.txt"}],"confirmed":true});
        let check = shelves::action(&f.repo, "shelf_restore_preview", restore.clone()).unwrap();
        assert!(check["error"].is_null(), "{check}");
        shelves::action(&f.repo, "shelf_restore", restore.clone()).unwrap();
        assert_eq!(fs::read_to_string(f.repo.join("extra.txt")).unwrap(), "untracked\n");
        assert!(shelves::action(&f.repo, "shelf_restore", restore).is_err());
        assert_eq!(shelves::action(&f.repo, "shelf_list", json!({})).unwrap().as_array().unwrap().len(), 1);
        assert!(shelves::action(&f.repo, "shelf_preview", json!({"files":[{"path":".env"}]})).is_err());
    }
    #[test]
    fn stash_inspect_apply_pop_and_reject_stale_reference() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "changed\n");
        f.write("untracked.txt", "extra\n");
        let list = stashes::action(
            &f.repo,
            "stash_create",
            json!({"message":"work","untracked":true}),
        )
        .unwrap();
        let entry = list[0].clone();
        assert!(
            stashes::action(&f.repo, "stash_show", entry.clone()).unwrap()["patch"]
                .as_str()
                .unwrap()
                .contains("changed")
        );
        assert!(!f.repo.join("untracked.txt").exists());
        stashes::action(&f.repo, "stash_apply", entry.clone()).unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "changed\n"
        );
        assert!(f.repo.join("untracked.txt").exists());
        git(&f.repo, &["reset", "--hard", "HEAD"]).unwrap();
        fs::remove_file(f.repo.join("untracked.txt")).unwrap();
        stashes::action(&f.repo, "stash_pop", entry.clone()).unwrap();
        assert_eq!(stashes::list(&f.repo).unwrap().as_array().unwrap().len(), 0);
        assert!(stashes::action(&f.repo, "stash_drop", entry).is_err());
    }
    #[test]
    fn history_actions_and_published_head_guard() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        f.write("file.txt", "feature\n");
        f.commit("feature");
        let feature = git(&f.repo, &["rev-parse", "HEAD"]).unwrap();
        f.call("switch", Some("main"), None).unwrap();
        f.call("cherry_pick", Some(feature.trim()), None).unwrap();
        let picked = git(&f.repo, &["rev-parse", "HEAD"]).unwrap();
        f.call("revert", Some(picked.trim()), None).unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "base\n"
        );
        f.call("amend", Some("revert feature"), None).unwrap();
        f.call("undo", None, None).unwrap();
        assert!(!git(&f.repo, &["diff", "--cached", "--name-only"])
            .unwrap()
            .is_empty());
        git(&f.repo, &["reset", "--hard", "HEAD"]).unwrap();
        git(&f.repo, &["update-ref", "refs/remotes/origin/main", "HEAD"]).unwrap();
        assert!(f.call("undo", None, None).is_err());
        assert!(f.call("amend", Some("blocked"), None).is_err());
    }
    #[test]
    fn cherry_pick_conflict_can_be_aborted() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        f.write("file.txt", "feature\n");
        f.commit("feature");
        let feature = git(&f.repo, &["rev-parse", "HEAD"]).unwrap();
        f.call("switch", Some("main"), None).unwrap();
        f.write("file.txt", "main\n");
        f.commit("main");
        assert!(f.call("cherry_pick", Some(feature.trim()), None).is_err());
        assert_eq!(
            f.call("status", None, None).unwrap()["inProgress"],
            "cherry-pick"
        );
        f.call("abort", None, None).unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "main\n"
        );
        assert_eq!(f.call("status", None, None).unwrap()["inProgress"], "");
    }
    #[test]
    fn worktrees_respect_locks_and_dirty_files() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        git(&f.repo, &["branch", "feature"]).unwrap();
        let location = f.dir.join("linked tree");
        let p = location.to_str().unwrap();
        assert!(f
            .call("worktree_add", Some("relative"), Some("feature"))
            .is_err());
        let list = f.call("worktree_add", Some(p), Some("feature")).unwrap();
        let listed = list
            .as_array()
            .unwrap()
            .iter()
            .find(|e| e["branch"] == "feature")
            .unwrap();
        let listed_path = listed["path"].as_str().unwrap();
        f.call("worktree_lock", Some(listed_path), None).unwrap();
        assert!(f.call("worktree_remove", Some(listed_path), None).is_err());
        f.call("worktree_unlock", Some(listed_path), None).unwrap();
        fs::write(location.join("file.txt"), "dirty\n").unwrap();
        assert!(f.call("worktree_remove", Some(listed_path), None).is_err());
        git(&location, &["restore", "file.txt"]).unwrap();
        f.call("worktree_remove", Some(listed_path), None).unwrap();
        assert!(!location.exists());
    }
    #[test]
    fn worktree_list_and_open_keep_exact_checkout_identity() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        let linked = f.dir.join("first").join("checkout");
        let detached = f.dir.join("second").join("checkout");
        let missing = f.dir.join("missing");
        let nested = f.repo.join("nested");
        for path in [&linked, &detached] {
            fs::create_dir(path.parent().unwrap()).unwrap();
        }
        for (path, args) in [
            (&linked, vec!["-b", "feature"]),
            (&detached, vec!["--detach"]),
            (&missing, vec!["--detach"]),
            (&nested, vec!["--detach"]),
        ] {
            let mut command = vec!["worktree", "add"];
            command.extend(args);
            command.extend([path.to_str().unwrap(), "HEAD"]);
            git(&f.repo, &command).unwrap();
        }
        git(&f.repo, &["worktree", "lock", linked.to_str().unwrap()]).unwrap();
        fs::remove_dir_all(&missing).unwrap();
        fs::remove_dir_all(&nested).unwrap();
        fs::create_dir(&nested).unwrap();
        GIT_CALLS.set(0);
        let list = f.call("worktree_list", None, None).unwrap();
        assert_eq!(GIT_CALLS.get(), 2, "one root lookup and one list, regardless of worktree count");
        let entry = |path: &Path| {
            list.as_array().unwrap().iter().find(|row| {
                row["path"].as_str().is_some_and(|p| Path::new(p) == path)
            }).unwrap()
        };
        assert_eq!(entry(&f.repo)["current"], true);
        assert_eq!(entry(&linked)["locked"], true);
        assert_eq!(entry(&linked)["branch"], "feature");
        assert_eq!(entry(&detached)["branch"], "");
        assert_eq!(entry(&missing)["missing"], true);
        assert_eq!(entry(&missing)["prunable"], true);
        let open = |path: &Path| {
            f.call("open_worktree", entry(path)["path"].as_str(), None)
        };
        let feature = open(&linked).unwrap();
        assert_eq!(feature["branch"], "feature");
        assert_eq!(feature["path"], entry(&linked)["path"]);
        assert_eq!(open(&detached).unwrap()["branch"], "");
        assert!(open(&missing).unwrap_err().contains("missing or unavailable"));
        assert!(open(&nested).unwrap_err().contains("no longer belongs"));

        fs::rename(&linked, f.dir.join("moved")).unwrap();
        fs::create_dir(&linked).unwrap();
        fs::copy(detached.join(".git"), linked.join(".git")).unwrap();
        assert!(open(&linked).unwrap_err().contains("no longer belongs"));
        fs::remove_file(linked.join(".git")).unwrap();
        git(&linked, &["init", "-b", "unrelated"]).unwrap();
        assert!(open(&linked).unwrap_err().contains("no longer belongs"));
        assert_eq!(f.call("status", None, None).unwrap()["branch"], "main");
    }

    #[test]
    fn tags_reflog_recovery_and_blame() {
        let f = Fixture::new();
        f.write("file.txt", "first\nsecond\n");
        f.commit("base");
        let log = f.call("reflog", None, None).unwrap();
        let hash = log[0]["hash"].as_str().unwrap();
        f.call("recover_branch", Some("recovered"), Some(hash))
            .unwrap();
        assert!(f
            .call("recover_branch", Some("bad name"), Some(hash))
            .is_err());
        let tags = f.call("tag_create", Some("v1"), Some(hash)).unwrap();
        assert_eq!(tags[0]["name"], "v1");
        let tag_log = f.call("tag_log", Some("v1"), Some("0")).unwrap();
        assert_eq!(tag_log[0]["subject"], "base");
        assert!(f.call("tag_log", Some("--all"), Some("0")).is_err());
        assert!(f.call("tag_log", Some("missing"), Some("0")).is_err());
        assert!(f.call("tag_create", Some("--bad"), None).is_err());
        assert_eq!(
            f.call("tag_delete", Some("v1"), None)
                .unwrap()
                .as_array()
                .unwrap()
                .len(),
            0
        );
        let lines = f.call("blame", Some("file.txt"), None).unwrap();
        assert_eq!(lines[1]["text"], "second");
        assert_eq!(lines[1]["line"], 2);
        assert!(f.call("blame", Some("../outside"), None).is_err());
    }
    #[test]
    fn interactive_rebase_rewords_squashes_and_keeps_backup() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "one\n");
        f.commit("one");
        f.write("file.txt", "two\n");
        f.commit("two");
        let p = rebase::test_plan(&f.repo, "HEAD~2").unwrap();
        let commits = p["commits"].as_array().unwrap();
        let script = f.dir.join("editor.sh");
        let body = "set -eu\nif [ \"$1\" = sequence ]; then\n  cp \"$BRANCHDESK_REBASE_STATE/todo\" \"$2\"\nelse\n  n=$(cat \"$BRANCHDESK_REBASE_STATE/cursor\")\n  cp \"$BRANCHDESK_REBASE_STATE/message-$n\" \"$2\"\n  echo $((n+1)) > \"$BRANCHDESK_REBASE_STATE/cursor\"\nfi\n";
        fs::write(&script, body).unwrap();
        let editor = format!(
            "sh '{}'",
            script
                .to_string_lossy()
                .replace('\\', "/")
                .replace('\'', "'\\''")
        );
        let payload = json!({"base":p["base"],"head":p["head"],"entries":[
            {"hash":commits[0]["hash"],"action":"reword","message":"first renamed"},
            {"hash":commits[1]["hash"],"action":"squash","message":"combined"}
        ]});
        rebase::test_start(&f.repo, payload, editor).unwrap();
        assert_eq!(
            git(&f.repo, &["log", "-1", "--format=%s"]).unwrap().trim(),
            "combined"
        );
        assert_eq!(
            git(&f.repo, &["rev-list", "--count", "HEAD"])
                .unwrap()
                .trim(),
            "2"
        );
        assert_eq!(
            revisions::commit(&f.repo, p["backup"].as_str().unwrap()).unwrap(),
            p["head"]
        );
    }
    #[test]
    fn interactive_rebase_rejects_stale_dirty_and_published_plans() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "one\n");
        f.commit("one");
        let p = rebase::test_plan(&f.repo, "HEAD~1").unwrap();
        let payload = json!({"base":p["base"],"head":p["head"],"entries":[
            {"hash":p["commits"][0]["hash"],"action":"pick"}
        ]});
        f.write("file.txt", "dirty\n");
        assert!(rebase::start(&f.repo, payload.clone()).is_err());
        git(&f.repo, &["restore", "file.txt"]).unwrap();
        git(&f.repo, &["update-ref", "refs/remotes/origin/main", "HEAD"]).unwrap();
        assert!(rebase::start(&f.repo, payload.clone()).is_err());
        let mut stale = payload;
        stale["allowPublished"] = json!(true);
        stale["head"] = json!("wrong");
        assert!(rebase::start(&f.repo, stale).is_err());
    }
    #[test]
    fn binary_conflict_selects_exact_blob_and_rejects_stale_snapshot() {
        let f = Fixture::new();
        fs::write(f.repo.join("file.txt"), [0, 1, 2]).unwrap();
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        fs::write(f.repo.join("file.txt"), [0, 3, 4]).unwrap();
        f.commit("feature");
        f.call("switch", Some("main"), None).unwrap();
        fs::write(f.repo.join("file.txt"), [0, 5, 6]).unwrap();
        f.commit("main");
        assert!(f.call("merge", Some("feature"), None).is_err());
        let info = f.call("conflict", Some("file.txt"), None).unwrap();
        assert_eq!(info["kind"], "binary");
        fs::write(f.repo.join("file.txt"), [0, 7, 8]).unwrap();
        let stale = json!({"snapshot":info["snapshot"],"choice":"theirs"}).to_string();
        assert!(f.call("resolve", Some("file.txt"), Some(&stale)).is_err());
        let fresh = f.call("conflict", Some("file.txt"), None).unwrap();
        let resolve = json!({"snapshot":fresh["snapshot"],"choice":"theirs"}).to_string();
        f.call("resolve", Some("file.txt"), Some(&resolve)).unwrap();
        assert_eq!(fs::read(f.repo.join("file.txt")).unwrap(), [0, 3, 4]);
        assert!(
            !f.call("status", None, None).unwrap()["changes"][0]["conflict"]
                .as_bool()
                .unwrap()
        );
    }
    #[test]
    fn modify_delete_conflict_can_resolve_as_deleted() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        git(&f.repo, &["rm", "file.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "delete"]).unwrap();
        f.call("switch", Some("main"), None).unwrap();
        f.write("file.txt", "modified\n");
        f.commit("modify");
        assert!(f.call("merge", Some("feature"), None).is_err());
        let info = f.call("conflict", Some("file.txt"), None).unwrap();
        assert_eq!(info["kind"], "modify-delete");
        assert_eq!(info["hasTheirs"], false);
        let resolve = json!({"snapshot":info["snapshot"],"choice":"theirs"}).to_string();
        f.call("resolve", Some("file.txt"), Some(&resolve)).unwrap();
        assert!(!f.repo.join("file.txt").exists());
    }
    #[test]
    fn rename_delete_conflict_can_keep_renamed_file() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.call("branch", Some("feature"), None).unwrap();
        git(&f.repo, &["rm", "file.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "delete"]).unwrap();
        f.call("switch", Some("main"), None).unwrap();
        git(&f.repo, &["mv", "file.txt", "renamed.txt"]).unwrap();
        git(&f.repo, &["commit", "-m", "rename"]).unwrap();
        assert!(f.call("merge", Some("feature"), None).is_err());
        let info = f.call("conflict", Some("renamed.txt"), None).unwrap();
        let payload = json!({"snapshot":info["snapshot"],"choice":"ours"}).to_string();
        f.call("resolve", Some("renamed.txt"), Some(&payload))
            .unwrap();
        assert_eq!(
            fs::read_to_string(f.repo.join("renamed.txt")).unwrap(),
            "base\n"
        );
        assert!(!f.call("status", None, None).unwrap()["changes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["conflict"] == true));
    }
    #[test]
    fn interrupted_interactive_rebase_can_continue_after_resolution() {
        let f=Fixture::new();f.write("file.txt","base\n");f.commit("base");
        f.write("file.txt","one\n");f.commit("one");f.write("file.txt","two\n");f.commit("two");
        let p=rebase::test_plan(&f.repo,"HEAD~2").unwrap();let commits=p["commits"].as_array().unwrap();
        let script=f.dir.join("editor.sh");
        fs::write(&script,"if [ \"$1\" = sequence ]; then cp \"$BRANCHDESK_REBASE_STATE/todo\" \"$2\"; fi\n").unwrap();
        let editor=format!("sh '{}'",script.to_string_lossy().replace('\\',"/").replace('\'',"'\\''"));
        let payload=json!({"base":p["base"],"head":p["head"],"entries":[
            {"hash":commits[1]["hash"],"action":"pick"},{"hash":commits[0]["hash"],"action":"pick"}]});
        assert!(rebase::test_start(&f.repo,payload,editor.clone()).is_err());
        for result in ["two\n","one\n"] {
            assert_eq!(history_actions::in_progress(&f.repo),"rebase");
            let info=f.call("conflict",Some("file.txt"),None).unwrap();
            let resolution=json!({"snapshot":info["snapshot"],"result":result}).to_string();
            f.call("resolve",Some("file.txt"),Some(&resolution)).unwrap();
            let _=rebase::test_finish(&f.repo,false,&editor);
        }
        assert!(history_actions::in_progress(&f.repo).is_empty());
        assert_eq!(fs::read_to_string(f.repo.join("file.txt")).unwrap(),"one\n");
        assert!(git(&f.repo,&["status","--porcelain"]).unwrap().is_empty());
        assert_eq!(revisions::commit(&f.repo,p["backup"].as_str().unwrap()).unwrap(),p["head"]);
    }
    #[test]
    fn interrupted_rebase_can_abort_to_original_head() {
        let f = Fixture::new();
        f.write("file.txt", "base\n");
        f.commit("base");
        f.write("file.txt", "one\n");
        f.commit("one");
        f.write("file.txt", "two\n");
        f.commit("two");
        let p = rebase::test_plan(&f.repo, "HEAD~2").unwrap();
        let c = p["commits"].as_array().unwrap();
        let script = f.dir.join("sequence.sh");
        fs::write(&script, "cp \"$BRANCHDESK_REBASE_STATE/todo\" \"$2\"\n").unwrap();
        let editor = format!(
            "sh '{}'",
            script
                .to_string_lossy()
                .replace('\\', "/")
                .replace('\'', "'\\''")
        );
        let payload = json!({"base":p["base"],"head":p["head"],"entries":[
            {"hash":c[1]["hash"],"action":"pick"},{"hash":c[0]["hash"],"action":"pick"}
        ]});
        assert!(rebase::test_start(&f.repo, payload, editor).is_err());
        assert_eq!(history_actions::in_progress(&f.repo), "rebase");
        f.call("abort", None, None).unwrap();
        assert_eq!(revisions::commit(&f.repo, "HEAD").unwrap(), p["head"]);
        assert_eq!(
            fs::read_to_string(f.repo.join("file.txt")).unwrap(),
            "two\n"
        );
    }
}
