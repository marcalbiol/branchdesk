use std::{
    cell::RefCell,
    collections::HashMap,
    io::Read,
    process::{Child, Command, Output, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

const CANCELLED: &str = "Git read cancelled";
type Token = Arc<AtomicBool>;
struct Entry {
    token: Token,
    active: bool,
    created: Instant,
}
fn registry() -> &'static Mutex<HashMap<String, Entry>> {
    static REGISTRY: OnceLock<Mutex<HashMap<String, Entry>>> = OnceLock::new();
    REGISTRY.get_or_init(Mutex::default)
}
fn entry() -> Entry {
    Entry {
        token: Arc::new(AtomicBool::new(false)),
        active: false,
        created: Instant::now(),
    }
}
pub fn register(id: &str) -> Token {
    let mut entries = registry().lock().unwrap_or_else(|e| e.into_inner());
    let item = entries.entry(id.to_owned()).or_insert_with(entry);
    item.active = true;
    item.token.clone()
}
pub fn finish(id: &str) {
    registry()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(id);
}
pub fn is_cancelled(token: &Option<Token>) -> bool {
    token.as_ref().is_some_and(|t| t.load(Ordering::SeqCst))
}
pub fn cancel(ids: Vec<String>) {
    let mut entries = registry().lock().unwrap_or_else(|e| e.into_inner());
    // Keep a bounded set of early cancellations in case IPC arrives before registration.
    entries.retain(|_, item| item.active || item.created.elapsed() < Duration::from_secs(60));
    for id in ids.into_iter().take(256).filter(|id| id.len() <= 100) {
        if !entries.contains_key(&id) && entries.values().filter(|e| !e.active).count() >= 256 {
            if let Some(old) = entries
                .iter()
                .filter(|(_, e)| !e.active)
                .min_by_key(|(_, e)| e.created)
                .map(|(key, _)| key.clone())
            {
                entries.remove(&old);
            }
        }
        entries
            .entry(id)
            .or_insert_with(entry)
            .token
            .store(true, Ordering::SeqCst);
    }
}
thread_local! {
    static CURRENT: RefCell<Option<Token>> = const { RefCell::new(None) };
}
pub fn with_token<T>(token: Option<Token>, f: impl FnOnce() -> T) -> T {
    struct Restore(Option<Token>);
    impl Drop for Restore {
        fn drop(&mut self) {
            CURRENT.with(|current| *current.borrow_mut() = self.0.take());
        }
    }
    let old = CURRENT.with(|current| current.replace(token));
    let _restore = Restore(old);
    f()
}
fn current() -> Option<Token> {
    CURRENT.with(|current| current.borrow().clone())
}
pub fn check() -> Result<(), String> {
    if is_cancelled(&current()) { Err(CANCELLED.into()) } else { Ok(()) }
}
fn stop(child: &mut Child) {
    #[cfg(windows)]
    {
        // Git may have spawned a helper that still holds the output pipes open.
        let _ = crate::background_command("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(unix)]
    unsafe {
        libc::kill(-(child.id() as i32), libc::SIGKILL);
    }
    let _ = child.kill();
    let _ = child.wait();
}
fn read_pipe(mut pipe: impl Read + Send + 'static) -> thread::JoinHandle<std::io::Result<Vec<u8>>> {
    thread::spawn(move || {
        let mut bytes = Vec::new();
        pipe.read_to_end(&mut bytes)?;
        Ok(bytes)
    })
}
pub fn output(command: &mut Command) -> Result<Output, String> {
    let Some(token) = current() else {
        return command
            .output()
            .map_err(|e| format!("Cannot launch Git: {e}"));
    };
    if token.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Cannot launch Git: {e}"))?;
    let stdout = read_pipe(child.stdout.take().ok_or("Missing Git stdout")?);
    let stderr = read_pipe(child.stderr.take().ok_or("Missing Git stderr")?);
    let status = loop {
        if token.load(Ordering::SeqCst) {
            stop(&mut child);
            let _ = stdout.join();
            let _ = stderr.join();
            return Err(CANCELLED.into());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => thread::sleep(Duration::from_millis(10)),
            Err(error) => {
                stop(&mut child);
                let _ = stdout.join();
                let _ = stderr.join();
                return Err(error.to_string());
            }
        }
    };
    let collect = |pipe: thread::JoinHandle<std::io::Result<Vec<u8>>>| {
        pipe.join()
            .map_err(|_| "Git output reader failed".to_string())?
            .map_err(|e| e.to_string())
    };
    let stdout = collect(stdout)?;
    let stderr = collect(stderr)?;
    if token.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cancellation_before_registration_is_preserved() {
        let id = "test-early-read";
        cancel(vec![id.into()]);
        let token = register(id);
        assert!(token.load(Ordering::SeqCst));
        finish(id);
    }
    #[test]
    fn cancels_running_process_and_leaves_other_reads_alone() {
        let id = "test-running-read";
        let token = register(id);
        let other = register("test-other-read");
        let worker = thread::spawn(move || {
            with_token(Some(token), || {
                #[cfg(windows)]
                let mut command = crate::background_command("ping");
                #[cfg(windows)]
                command.args(["-n", "20", "127.0.0.1"]);
                #[cfg(unix)]
                let mut command = {
                    let mut c = Command::new("sleep");
                    c.arg("20");
                    c
                };
                output(&mut command)
            })
        });
        thread::sleep(Duration::from_millis(150));
        cancel(vec![id.into()]);
        assert!(matches!(worker.join().unwrap(), Err(e) if e == CANCELLED));
        assert!(!other.load(Ordering::SeqCst));
        finish(id);
        finish("test-other-read");
    }
}
