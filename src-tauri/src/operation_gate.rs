use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, OnceLock, Weak},
};
use tokio::sync::{Mutex as AsyncMutex, OwnedMutexGuard, OwnedSemaphorePermit, Semaphore};

const MAX_ACTIVE: usize = 8;

struct Gate {
    slots: Arc<Semaphore>,
    repositories: Mutex<HashMap<PathBuf, Weak<AsyncMutex<()>>>>,
}

fn gate() -> &'static Gate {
    static GATE: OnceLock<Gate> = OnceLock::new();
    GATE.get_or_init(|| Gate {
        slots: Arc::new(Semaphore::new(MAX_ACTIVE)),
        repositories: Mutex::default(),
    })
}

pub struct Permit {
    _repository: Option<OwnedMutexGuard<()>>,
    _slot: OwnedSemaphorePermit,
}

// Reads remain available while a fetch or another mutation is running.
// Unknown actions are treated as mutations.
fn is_read(action: &str) -> bool {
    matches!(action,
        "open" | "open_worktree" | "open_light" | "open_worktree_light" | "status" | "status_metadata" | "worktree_status" | "project_files" | "project_file_search"
        | "project_file_preview" | "project_file_media" | "branch_info" | "branch_log" | "tag_log" | "remote_log"
        | "remote_list" | "rebase_preview" | "worktree_list" | "worktree_resolve_base" | "reflog" | "blame"
        | "tag_list" | "stash_list" | "stash_show" | "shelf_list" | "shelf_preview" | "shelf_read" | "shelf_restore_preview" | "partial_diff" | "revision_files"
        | "revision_content" | "content" | "conflict" | "log" | "log_page" | "history_search"
        | "commit_info" | "commit_children" | "commit_tree" | "commit_file" | "commit_local_file" | "commit_compare"
        | "file_history" | "file_history_content" | "find_in_files"
        | "push_review_preview" | "push_review_files" | "extensions_status")
}

async fn slot() -> Result<OwnedSemaphorePermit, String> {
    gate().slots.clone().acquire_owned().await.map_err(|e| e.to_string())
}
pub async fn standalone() -> Result<OwnedSemaphorePermit, String> {
    slot().await
}

async fn repository(key: PathBuf) -> OwnedMutexGuard<()> {
    let lock = {
        let mut locks = gate().repositories.lock().unwrap_or_else(|e| e.into_inner());
        locks.retain(|_, value| value.strong_count() > 0);
        match locks.get(&key).and_then(Weak::upgrade) {
            Some(lock) => lock,
            None => {
                let lock = Arc::new(AsyncMutex::new(()));
                locks.insert(key, Arc::downgrade(&lock));
                lock
            }
        }
    };
    lock.lock_owned().await
}

pub async fn acquire(path: &str, action: &str) -> Result<Permit, String> {
    let repository = if is_read(action) {
        None
    } else {
        // Linked worktrees share refs and must share the same mutation lock.
        let discovery_slot = slot().await?;
        let path = path.to_owned();
        let key = tauri::async_runtime::spawn_blocking(move || {
            let common = crate::git(Path::new(&path), &[
                "rev-parse", "--path-format=absolute", "--git-common-dir",
            ])?;
            std::fs::canonicalize(common.trim()).map_err(|e| e.to_string())
        }).await.map_err(|e| e.to_string())??;
        drop(discovery_slot);
        Some(repository(key).await)
    };
    // Queued mutations do not occupy global slots while waiting for their repo.
    Ok(Permit { _repository: repository, _slot: slot().await? })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn reads_do_not_take_mutation_locks() {
        assert!(is_read("status") && is_read("content") && is_read("log_page"));
        assert!(!is_read("fetch") && !is_read("stage") && !is_read("unknown"));
    }

    #[test]
    fn locks_serialize_one_repository_and_allow_another() {
        tauri::async_runtime::block_on(async {
            let first = repository(PathBuf::from("fixture-a")).await;
            let other = tokio::time::timeout(Duration::from_secs(1), repository(PathBuf::from("fixture-b"))).await.unwrap();
            assert!(tokio::time::timeout(Duration::from_millis(30), repository(PathBuf::from("fixture-a"))).await.is_err());
            drop(first);
            assert!(tokio::time::timeout(Duration::from_secs(1), repository(PathBuf::from("fixture-a"))).await.is_ok());
            drop(other);
        });
    }
}
