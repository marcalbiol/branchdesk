use regex::Regex;
use serde::Serialize;
use std::{
    cell::Cell,
    collections::VecDeque,
    path::Path,
    process::Output,
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_ENTRIES: usize = 200;
const MAX_OUTPUT: usize = 12_000;

#[derive(Clone, Serialize)]
pub struct Entry {
    pub(crate) id: u64,
    pub(crate) time: u64,
    pub(crate) repo: String,
    pub(crate) command: String,
    pub(crate) success: bool,
    pub(crate) output: String,
}

#[derive(Default)]
struct Console {
    sequence: u64,
    entries: VecDeque<Entry>,
}

fn console() -> &'static Mutex<Console> {
    static CONSOLE: OnceLock<Mutex<Console>> = OnceLock::new();
    CONSOLE.get_or_init(Mutex::default)
}

thread_local! {
    static RECORD: Cell<bool> = const { Cell::new(false) };
}

pub fn with_recording<T>(enabled: bool, action: impl FnOnce() -> T) -> T {
    struct Restore(bool);
    impl Drop for Restore {
        fn drop(&mut self) {
            RECORD.set(self.0);
        }
    }
    let _restore = Restore(RECORD.replace(enabled));
    action()
}

fn redact(value: &str) -> String {
    static PATTERNS: OnceLock<Vec<(Regex, &'static str)>> = OnceLock::new();
    let patterns = PATTERNS.get_or_init(|| {
        [
            (r"(?i)(https?|ssh|git)://[^\s/]*@", "$1://[redacted]@"),
            (r"(?i)(https?|ssh|git)://[^\s?#]+[?#][^\s]*", "$1://[redacted]"),
            (r"(?i)(authorization\s*[:=]\s*)(?:bearer\s+|basic\s+)?[^\s,;]+", "$1[redacted]"),
            (r"(?i)((?:access[_-]?token|token|password|passwd|secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+", "$1[redacted]"),
            (r"(?i)(--(?:password|passwd|token|secret|api-key)\s+)[^\s]+", "$1[redacted]"),
            (r"\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|glpat-[A-Za-z0-9_-]+)\b", "[redacted]"),
        ]
        .into_iter()
        .map(|(pattern, replacement)| (Regex::new(pattern).unwrap(), replacement))
        .collect()
    });
    let mut clean = value.to_owned();
    for (pattern, replacement) in patterns {
        clean = pattern.replace_all(&clean, *replacement).into_owned();
    }
    let mut end = clean.len().min(MAX_OUTPUT);
    while !clean.is_char_boundary(end) {
        end -= 1;
    }
    clean.truncate(end);
    clean
}

pub fn record(repo: &Path, args: &[&str], result: &Result<Output, String>) {
    let mut index = 0;
    while index < args.len() {
        match args[index] {
            "-c" => index += 2,
            "--literal-pathspecs" => index += 1,
            _ => break,
        }
    }
    let command = args.get(index).copied().unwrap_or("");
    let subcommand = args.get(index + 1).copied().unwrap_or("");
    let recordable = match command {
        "remote" => matches!(subcommand, "add" | "remove" | "set-url"),
        "branch" => {
            matches!(subcommand, "-m" | "-d" | "-D" | "--" | "--unset-upstream")
                || subcommand.starts_with("--set-upstream-to=")
        }
        "worktree" => matches!(subcommand, "add" | "remove" | "lock" | "unlock"),
        "stash" => matches!(subcommand, "push" | "apply" | "pop" | "drop"),
        "add" | "reset" | "commit" | "switch" | "merge" | "fetch" | "pull" | "push"
        | "cherry-pick" | "revert" | "rebase" | "update-ref" | "tag" | "apply" | "clone"
        | "--version" => true,
        _ => false,
    };
    if !RECORD.get() || !recordable {
        return;
    }
    let (success, output) = match result {
        Ok(output) => {
            let stdout = String::from_utf8_lossy(&output.stdout);
            let stderr = String::from_utf8_lossy(&output.stderr);
            (output.status.success(), format!("{stdout}{stderr}"))
        }
        Err(error) => (false, error.clone()),
    };
    let mut state = console().lock().unwrap_or_else(|e| e.into_inner());
    state.sequence += 1;
    let entry = Entry {
        id: state.sequence,
        time: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
        repo: redact(&repo.to_string_lossy()),
        command: redact(&format!("git {}", args.join(" "))),
        success,
        output: redact(&output),
    };
    state.entries.push_back(entry);
    while state.entries.len() > MAX_ENTRIES {
        state.entries.pop_front();
    }
}

#[tauri::command]
pub fn git_console_entries() -> Vec<Entry> {
    console()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .entries
        .iter()
        .cloned()
        .collect()
}

#[tauri::command]
pub fn clear_git_console(repo: String) {
    console()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .entries
        .retain(|entry| entry.repo != repo);
}

#[tauri::command]
pub async fn git_console_probe(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo = crate::root(&path)?;
        let name = redact(&repo.to_string_lossy());
        if !git_console_entries().iter().any(|entry| entry.repo == name) {
            with_recording(true, || crate::run(&repo, &["--version"]))?;
        }
        Ok(())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_credentials_and_limits_utf8_output() {
        let value = redact("https://user:pass@example.com/repo?token=abc Authorization: Bearer abc --password secret ghp_123456");
        for secret in [
            "user:pass",
            "token=abc",
            "Bearer abc",
            "secret ghp",
            "ghp_123456",
        ] {
            assert!(!value.contains(secret), "{value}");
        }
        let long = redact(&"界".repeat(MAX_OUTPUT));
        assert!(long.len() <= MAX_OUTPUT);
    }
}
