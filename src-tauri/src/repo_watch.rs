use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    fs,
    path::Path,
    sync::{mpsc, Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
enum Change {
    Worktree,
    Full,
    Rescan,
}

#[derive(Clone, Serialize)]
struct Notice {
    path: String,
    kind: Change,
}

#[derive(Default, Clone)]
pub struct RepoWatch(Arc<Mutex<(u64, Option<RecommendedWatcher>)>>);

fn ignored(path: &Path) -> bool {
    path.components().any(|c| {
        matches!(
            c.as_os_str()
                .to_string_lossy()
                .to_ascii_lowercase()
                .as_str(),
            ".git"
                | ".branchdesk"
                | "node_modules"
                | "target"
                | "dist"
                | "build"
                | ".next"
                | ".cache"
                | "coverage"
        )
    })
}

fn classify(event: &Event, root: &Path, git_dir: &Path, common: &Path) -> Option<Change> {
    if event.need_rescan() {
        return Some(Change::Rescan);
    }
    if matches!(event.kind, EventKind::Access(_)) {
        return None;
    }
    let mut result = None;
    for path in &event.paths {
        let kind = if let Ok(relative) = path
            .strip_prefix(git_dir)
            .or_else(|_| path.strip_prefix(common))
        {
            let first = relative
                .components()
                .next()
                .map(|c| c.as_os_str().to_string_lossy().to_lowercase());
            match first.as_deref() {
                Some("index") => Change::Worktree,
                Some(
                    "head" | "refs" | "packed-refs" | "config" | "config.worktree" | "merge_head"
                    | "cherry_pick_head" | "revert_head" | "rebase-merge" | "rebase-apply",
                ) => Change::Full,
                _ => continue,
            }
        } else if let Ok(relative) = path.strip_prefix(root) {
            if ignored(relative) {
                continue;
            }
            if matches!(
                event.kind,
                EventKind::Create(notify::event::CreateKind::Folder)
                    | EventKind::Remove(notify::event::RemoveKind::Folder)
                    | EventKind::Modify(notify::event::ModifyKind::Name(_))
            ) {
                Change::Rescan
            } else {
                Change::Worktree
            }
        } else {
            continue;
        };
        result = Some(result.map_or(kind, |old: Change| old.max(kind)));
    }
    result
}

fn create(app: AppHandle, path: String) -> Result<RecommendedWatcher, String> {
    let repository = crate::root(&path)?;
    let dirs = crate::git(
        &repository,
        &[
            "rev-parse",
            "--path-format=absolute",
            "--git-dir",
            "--git-common-dir",
        ],
    )?;
    let root = fs::canonicalize(repository).map_err(|e| e.to_string())?;
    let mut lines = dirs.lines();
    let git_dir = fs::canonicalize(lines.next().ok_or("Missing Git directory")?)
        .map_err(|e| e.to_string())?;
    let common = fs::canonicalize(lines.next().ok_or("Missing Git common directory")?)
        .map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<Change>();
    let callback_root = root.clone();
    let callback_git = git_dir.clone();
    let callback_common = common.clone();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
        let kind = match event {
            Ok(event) => classify(&event, &callback_root, &callback_git, &callback_common),
            Err(_) => Some(Change::Rescan),
        };
        if let Some(kind) = kind {
            let _ = tx.send(kind);
        }
    })
    .map_err(|e| e.to_string())?;
    #[cfg(any(windows, target_os = "macos"))]
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        // Avoid recursive registration of dependency trees on inotify systems.
        let mut dirs = vec![root.clone()];
        let mut count = 0;
        while let Some(dir) = dirs.pop() {
            if count >= 4096 {
                return Err("Directory watch limit reached".into());
            }
            watcher
                .watch(&dir, RecursiveMode::NonRecursive)
                .map_err(|e| e.to_string())?;
            count += 1;
            if let Ok(entries) = fs::read_dir(dir) {
                for entry in entries.flatten() {
                    if entry
                        .file_type()
                        .is_ok_and(|t| t.is_dir() && !t.is_symlink())
                        && !ignored(entry.path().strip_prefix(&root).unwrap_or(&entry.path()))
                    {
                        dirs.push(entry.path());
                    }
                }
            }
        }
    }
    for dir in [&git_dir, &common] {
        // Root recursion may already cover these paths. Explicit watches also
        // cover linked worktrees whose Git directory lives elsewhere.
        watcher
            .watch(dir, RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;
    }
    for dir in [git_dir.join("refs"), common.join("refs")] {
        if dir.is_dir() {
            watcher
                .watch(&dir, RecursiveMode::Recursive)
                .map_err(|e| e.to_string())?;
        }
    }
    thread::spawn(move || {
        while let Ok(mut kind) = rx.recv() {
            while let Ok(next) = rx.recv_timeout(Duration::from_millis(200)) {
                kind = kind.max(next);
            }
            let _ = app.emit(
                "repository-change",
                Notice {
                    path: path.clone(),
                    kind,
                },
            );
        }
    });
    Ok(watcher)
}

impl RepoWatch {
    fn begin(&self, generation: u64) -> bool {
        let mut state = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if generation < state.0 {
            return false;
        }
        state.0 = generation;
        let old = state.1.take();
        drop(state);
        drop(old);
        true
    }
    fn install(&self, generation: u64, watcher: RecommendedWatcher) {
        let mut state = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if generation == state.0 {
            state.1 = Some(watcher);
        }
    }
}

#[tauri::command]
pub async fn watch_repository(
    app: AppHandle,
    state: tauri::State<'_, RepoWatch>,
    path: Option<String>,
    generation: u64,
) -> Result<(), String> {
    let manager = state.inner().clone();
    if !manager.begin(generation) {
        return Ok(());
    }
    let Some(path) = path else {
        return Ok(());
    };
    tauri::async_runtime::spawn_blocking(move || {
        let watcher = create(app, path)?;
        manager.install(generation, watcher);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn classifies_worktree_git_and_lost_events() {
        let root = Path::new("repo");
        let git = Path::new("repo/.git");
        let event = |path: &str| {
            Event::new(EventKind::Modify(notify::event::ModifyKind::Any)).add_path(path.into())
        };
        assert!(classify(&event("repo/src/file"), root, git, git) == Some(Change::Worktree));
        assert!(classify(&event("repo/node_modules/a"), root, git, git).is_none());
        assert!(classify(&event("repo/.git/objects/ab"), root, git, git).is_none());
        assert!(classify(&event("repo/.git/index"), root, git, git) == Some(Change::Worktree));
        assert!(classify(&event("repo/.git/packed-refs"), root, git, git) == Some(Change::Full));
        assert!(
            classify(&event("repo/.git/refs/heads/main"), root, git, git) == Some(Change::Full)
        );
        assert!(
            classify(
                &event("repo/src").set_flag(notify::event::Flag::Rescan),
                root,
                git,
                git
            ) == Some(Change::Rescan)
        );
    }
}
