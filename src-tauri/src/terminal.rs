use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use serde_json::json;
use std::{
    collections::HashMap,
    env,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::{Emitter, State, WebviewWindow};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
}
#[derive(Clone, Default)]
pub struct Terminals(Arc<Mutex<HashMap<String, Session>>>);

fn locate(name: &str) -> Option<PathBuf> {
    let path = Path::new(name);
    if path.is_absolute() && path.is_file() {
        return Some(path.to_owned());
    }
    env::var_os("PATH").and_then(|paths| {
        env::split_paths(&paths)
            .map(|dir| dir.join(name))
            .find(|p| p.is_file())
    })
}
fn profiles() -> Vec<(String, &'static str, PathBuf)> {
    let mut list: Vec<(String, &'static str, PathBuf)> = Vec::new();
    #[cfg(windows)]
    {
        let system = env::var_os("SystemRoot").map(PathBuf::from);
        let powershell = system.as_ref().map(|p| {
            p.join("System32")
                .join("WindowsPowerShell")
                .join("v1.0")
                .join("powershell.exe")
        });
        let cmd = system.as_ref().map(|p| p.join("System32").join("cmd.exe"));
        for (id, label, file) in [
            (
                "powershell",
                "Windows PowerShell",
                powershell
                    .filter(|p| p.is_file())
                    .or_else(|| locate("powershell.exe")),
            ),
            ("pwsh", "PowerShell 7", locate("pwsh.exe")),
            (
                "cmd",
                "Command Prompt",
                cmd.filter(|p| p.is_file()).or_else(|| locate("cmd.exe")),
            ),
        ] {
            if let Some(file) = file {
                list.push((id.into(), label, file));
            }
        }
    }
    #[cfg(not(windows))]
    {
        for (id, label) in [
            ("bash", "Bash"),
            ("zsh", "Zsh"),
            ("sh", "Sh"),
            ("fish", "Fish"),
        ] {
            if let Some(file) = locate(id).or_else(|| locate(&format!("/bin/{id}"))) {
                list.push((id.into(), label, file));
            }
        }
        if let Ok(shell) = env::var("SHELL") {
            if let Some(index) = list.iter().position(|(id, _, _)| {
                Path::new(&shell)
                    .file_name()
                    .is_some_and(|n| n == id.as_str())
            }) {
                let profile = list.remove(index);
                list.insert(0, profile);
            }
        }
    }
    list
}
#[derive(Serialize)]
pub struct Profile {
    id: String,
    label: &'static str,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
}
fn size(rows: u16, cols: u16) -> PtySize {
    PtySize {
        rows: rows.clamp(2, 500),
        cols: cols.clamp(2, 1000),
        pixel_width: 0,
        pixel_height: 0,
    }
}
fn stop(session: Session) {
    let Ok(mut child) = session.child.lock() else {
        return;
    };
    if child.try_wait().ok().flatten().is_none() {
        #[cfg(windows)]
        if let Some(pid) = child.process_id() {
            let _ = std::process::Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/T", "/F"])
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status();
        }
        #[cfg(unix)]
        if let Some(pid) = child.process_id() {
            unsafe {
                if libc::getpgid(pid as i32) == pid as i32 {
                    libc::kill(-(pid as i32), libc::SIGHUP);
                }
            }
        }
        let _ = child.kill();
    }
}
impl Terminals {
    pub fn close_all(&self) {
        let sessions = self
            .0
            .lock()
            .map(|mut m| m.drain().map(|(_, s)| s).collect::<Vec<_>>())
            .unwrap_or_default();
        for session in sessions {
            stop(session);
        }
    }
    fn start(
        &self,
        window: WebviewWindow,
        id: String,
        path: String,
        shell: String,
        rows: u16,
        cols: u16,
    ) -> Result<(), String> {
        if !valid_id(&id) {
            return Err("Invalid terminal ID".into());
        }
        let repo = super::root(&path)?;
        let profile = profiles()
            .into_iter()
            .find(|(name, _, _)| name == &shell)
            .ok_or("Shell is unavailable")?;
        let mut sessions = self.0.lock().map_err(|e| e.to_string())?;
        if sessions.contains_key(&id) || sessions.len() >= 16 {
            return Err("Terminal limit reached or ID already in use".into());
        }
        let pair = native_pty_system()
            .openpty(size(rows, cols))
            .map_err(|e| e.to_string())?;
        let reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let mut command = CommandBuilder::new(profile.2);
        command.cwd(repo);
        #[cfg(windows)]
        if shell == "powershell" || shell == "pwsh" {
            command.arg("-NoLogo");
        }
        let child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| e.to_string())?;
        drop(pair.slave);
        let child = Arc::new(Mutex::new(child));
        sessions.insert(
            id.clone(),
            Session {
                master: pair.master,
                writer: Arc::new(Mutex::new(writer)),
                child: child.clone(),
            },
        );
        drop(sessions);
        let output_window = window.clone();
        let output_id = id.clone();
        std::thread::spawn(move || {
            let mut reader = reader;
            let mut buffer = [0u8; 8192];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let _ = output_window.emit(
                            "terminal-output",
                            json!({"id":output_id,"data":&buffer[..n]}),
                        );
                    }
                }
            }
        });
        // ConPTY can keep its output pipe open after the shell exits. Monitor
        // the child independently so closing the master releases that pipe.
        let manager = self.clone();
        std::thread::spawn(move || {
            let code = loop {
                match child
                    .lock()
                    .map_err(|_| ())
                    .and_then(|mut c| c.try_wait().map_err(|_| ()))
                {
                    Ok(Some(status)) => break Some(status.exit_code()),
                    Err(_) => break None,
                    Ok(None) => std::thread::sleep(std::time::Duration::from_millis(100)),
                }
            };
            let session = manager.0.lock().ok().and_then(|mut m| m.remove(&id));
            drop(session);
            let _ = window.emit("terminal-exit", json!({"id":id,"code":code}));
        });
        Ok(())
    }
}
#[tauri::command]
pub fn terminal_profiles() -> Vec<Profile> {
    profiles()
        .into_iter()
        .map(|(id, label, _)| Profile { id, label })
        .collect()
}
#[tauri::command]
pub async fn terminal_start(
    window: WebviewWindow,
    state: State<'_, Terminals>,
    id: String,
    path: String,
    shell: String,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.start(window, id, path, shell, rows, cols))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn terminal_write(
    state: State<'_, Terminals>,
    id: String,
    data: String,
) -> Result<(), String> {
    if data.len() > 65536 {
        return Err("Terminal input too large".into());
    }
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let writer = {
            let sessions = manager.0.lock().map_err(|e| e.to_string())?;
            sessions.get(&id).ok_or("Terminal closed")?.writer.clone()
        };
        let mut writer = writer.lock().map_err(|e| e.to_string())?;
        writer
            .write_all(data.as_bytes())
            .and_then(|_| writer.flush())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn terminal_resize(
    state: State<'_, Terminals>,
    id: String,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let sessions = state.0.lock().map_err(|e| e.to_string())?;
    sessions
        .get(&id)
        .ok_or("Terminal closed")?
        .master
        .resize(size(rows, cols))
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn terminal_close(state: State<'_, Terminals>, id: String) -> Result<(), String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let session = manager.0.lock().map_err(|e| e.to_string())?.remove(&id);
        if let Some(session) = session {
            stop(session);
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Duration};

    #[test]
    fn ids_and_dimensions_are_bounded() {
        assert!(valid_id("a-123"));
        assert!(!valid_id("../escape"));
        assert!(!valid_id(""));
        assert_eq!(size(0, u16::MAX).rows, 2);
        assert_eq!(size(0, u16::MAX).cols, 1000);
    }

    #[test]
    fn real_pty_accepts_input_and_resize() {
        let pair = native_pty_system().openpty(size(24, 80)).unwrap();
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        #[cfg(windows)]
        let mut command = {
            let path = profiles().into_iter().find(|p| p.0 == "cmd").unwrap().2;
            let mut c = CommandBuilder::new(path);
            c.args(["/D", "/Q"]);
            c
        };
        #[cfg(not(windows))]
        let mut command = CommandBuilder::new("/bin/sh");
        command.cwd(env::temp_dir());
        let mut child = pair.slave.spawn_command(command).unwrap();
        drop(pair.slave);
        pair.master.resize(size(30, 100)).unwrap();
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            // ConPTY asks the terminal for its cursor position before starting.
            // Answer the device status report just as xterm does.
            let mut buf = [0; 1024];
            let mut output = Vec::new();
            let mut sent = false;
            #[cfg(not(windows))]
            {
                let _ = writer.write_all(b"echo BRANCHDESK_PTY_OK\r");
                let _ = writer.flush();
                sent = true;
            }
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        output.extend_from_slice(&buf[..n]);
                        if !sent && output.windows(4).any(|w| w == b"\x1b[6n") {
                            let _ = writer.write_all(b"\x1b[1;1R");
                            std::thread::sleep(Duration::from_millis(300));
                            let _ = writer.write_all(b"echo BRANCHDESK_PTY_OK\r");
                            let _ = writer.flush();
                            sent = true;
                        }
                        if tx.send(Ok(buf[..n].to_vec())).is_err() {
                            break;
                        }
                    }
                    Err(e) => {
                        let _ = tx.send(Err(e.to_string()));
                        break;
                    }
                }
            }
        });
        let deadline = std::time::Instant::now() + Duration::from_secs(20);
        let mut output = Vec::new();
        while std::time::Instant::now() < deadline {
            match rx.recv_timeout(deadline.saturating_duration_since(std::time::Instant::now())) {
                Ok(Ok(bytes)) => {
                    output.extend(bytes);
                    if String::from_utf8_lossy(&output).contains("BRANCHDESK_PTY_OK") {
                        break;
                    }
                }
                other => {
                    eprintln!("PTY read ended: {other:?}");
                    break;
                }
            }
        }
        let _ = child.kill();
        assert!(
            String::from_utf8_lossy(&output).contains("BRANCHDESK_PTY_OK"),
            "PTY output: {:?}",
            String::from_utf8_lossy(&output)
        );
    }
}
