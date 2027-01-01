use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, VecDeque},
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    process::{Child, Stdio},
    sync::{Arc, Mutex},
};
use tauri::State;

const OUTPUT_LIMIT: usize = 128 * 1024;
const SERVICE: &str = "Branchdesk execution profiles";

// Probe loopback only. No remote hosts or arbitrary URLs are accepted.
#[tauri::command]
pub async fn run_port_probe(port: u16) -> Result<bool, String> {
    if port == 0 { return Err("Invalid port".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
        std::net::TcpStream::connect_timeout(&address, std::time::Duration::from_millis(250)).is_ok()
    }).await.map_err(|e| e.to_string())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunProfile {
    executable: String,
    args: Vec<String>,
    cwd: String,
    env: HashMap<String, String>,
    secrets: HashMap<String, String>,
}

fn sensitive(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    ["PASSWORD", "PASSWD", "TOKEN", "SECRET", "CREDENTIAL", "PRIVATE_KEY", "API_KEY", "ACCESS_KEY"]
        .iter().any(|part| upper.contains(part))
}
fn valid_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= 128 &&
        key.bytes().enumerate().all(|(i, c)| c == b'_' || c.is_ascii_alphabetic() || (i > 0 && c.is_ascii_digit()))
}
fn valid_reference(name: &str) -> bool {
    !name.is_empty() && name.len() <= 128 && name.chars().all(|c| c.is_alphanumeric() || "-_.".contains(c))
}
fn credential(name: &str) -> Result<keyring::Entry, String> {
    if !valid_reference(name) { return Err("Invalid secret reference".into()); }
    keyring::Entry::new(SERVICE, name).map_err(|_| "System credential store unavailable".into())
}
fn working_dir(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = Path::new(relative);
    if path.is_absolute() || path.components().any(|c| !matches!(c, Component::Normal(_) | Component::CurDir)) {
        return Err("Working directory must be relative to the worktree".into());
    }
    let root = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let dir = fs::canonicalize(root.join(path)).map_err(|e| e.to_string())?;
    if !dir.starts_with(&root) || !dir.is_dir() { return Err("Working directory is outside the worktree".into()); }
    Ok(dir)
}
fn validate(profile: &RunProfile) -> Result<(), String> {
    if profile.executable.trim().is_empty() || profile.executable.contains('\0') ||
        profile.args.len() > 128 || profile.args.iter().any(|a| a.contains('\0')) {
        return Err("Invalid executable or arguments".into());
    }
    for (key, value) in &profile.env {
        if !valid_key(key) || sensitive(key) || value.contains('\0') || profile.secrets.contains_key(key) {
            return Err("Invalid or sensitive environment variable; use a secret reference".into());
        }
    }
    for (key, reference) in &profile.secrets {
        if !valid_key(key) || !valid_reference(reference) { return Err("Invalid secret reference".into()); }
    }
    Ok(())
}

pub(crate) fn package_arguments(name: &str, manager: &str, args: Vec<String>,
    env: &HashMap<String, String>) -> Result<Vec<String>, String> {
    if args.len() > 128 || args.iter().any(|arg| arg.contains('\0') || arg.len() > 2048) ||
        args.iter().map(String::len).sum::<usize>() > 8192 {
        return Err("Invalid package script arguments".into());
    }
    if env.len() > 32 || env.iter().any(|(key,value)| {
        !valid_key(key) || sensitive(key) || value.contains('\0') || value.len() > 2048 ||
        key.to_ascii_uppercase().starts_with("BRANCHDESK_")
    }) {
        return Err("Invalid or sensitive package script environment".into());
    }
    let mut command = vec!["run".into(), name.into()];
    if manager == "npm" && !args.is_empty() { command.push("--".into()); }
    command.extend(args);
    Ok(command)
}
// Windows package managers commonly install .cmd launchers on PATH.
#[cfg(windows)]
fn executable_path(name: &str) -> PathBuf {
    let path = Path::new(name);
    if path.components().count() != 1 || path.extension().is_some() {
        return path.to_owned();
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for extension in ["exe", "com", "cmd", "bat"] {
                let candidate = dir.join(format!("{name}.{extension}"));
                if candidate.is_file() { return candidate; }
            }
        }
    }
    path.to_owned()
}
struct Running {
    child: Child,
    output: Arc<Mutex<VecDeque<u8>>>,
    code: Option<i32>,
    finished: bool,
}
#[derive(Clone, Default)]
pub struct Runs(Arc<Mutex<HashMap<String, Running>>>);
#[derive(Serialize)]
pub struct Snapshot {
    output: String,
    code: Option<i32>,
    finished: bool,
}
fn read_output<R: Read + Send + 'static>(mut reader: R, output: Arc<Mutex<VecDeque<u8>>>) {
    std::thread::spawn(move || {
        let mut buf = [0; 4096];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 { break; }
            if let Ok(mut ring) = output.lock() {
                ring.extend(&buf[..n]);
                while ring.len() > OUTPUT_LIMIT { ring.pop_front(); }
            }
        }
    });
}
fn stop_child(child: &mut Child) {
    if child.try_wait().ok().flatten().is_some() { return; }
    #[cfg(windows)]
    {
        let _ = super::background_command("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    #[cfg(unix)]
    unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL); }
    let _ = child.kill();
    let _ = child.wait();
}
impl Runs {
    pub fn close_all(&self) {
        if let Ok(mut runs) = self.0.lock() {
            for (_, mut run) in runs.drain() { stop_child(&mut run.child); }
        }
    }
    fn start(&self, id: String, path: String, profile: RunProfile) -> Result<(), String> {
        if id.is_empty() || id.len() > 80 || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-') {
            return Err("Invalid run ID".into());
        }
        validate(&profile)?;
        let root = super::root(&path)?;
        if fs::canonicalize(&root).map_err(|e| e.to_string())? != fs::canonicalize(&path).map_err(|e| e.to_string())? {
            return Err("Expected the active worktree root".into());
        }
        let cwd = working_dir(&root, &profile.cwd)?;
        #[cfg(windows)]
        let executable = executable_path(&profile.executable);
        #[cfg(not(windows))]
        let executable = PathBuf::from(&profile.executable);
        let mut command = super::background_command(&executable.to_string_lossy());
        command.args(&profile.args).current_dir(cwd).envs(&profile.env)
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        for (key, reference) in &profile.secrets {
            let value = credential(reference)?.get_password().map_err(|_| format!("Secret unavailable: {reference}"))?;
            command.env(key, value);
        }
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut runs = self.0.lock().map_err(|e| e.to_string())?;
        if runs.contains_key(&id) || runs.len() >= 32 { return Err("Run limit reached or ID already in use".into()); }
        let mut child = command.spawn().map_err(|e| format!("Unable to start executable: {e}"))?;
        let output = Arc::new(Mutex::new(VecDeque::new()));
        if let Some(stdout) = child.stdout.take() { read_output(stdout, output.clone()); }
        if let Some(stderr) = child.stderr.take() { read_output(stderr, output.clone()); }
        runs.insert(id, Running { child, output, code: None, finished: false });
        Ok(())
    }
}
#[tauri::command]
pub async fn run_start(state: State<'_, Runs>, id: String, path: String, profile: RunProfile) -> Result<(), String> {
    let runs = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runs.start(id, path, profile)).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn run_snapshot(state: State<'_, Runs>, id: String) -> Result<Snapshot, String> {
    let mut runs = state.0.lock().map_err(|e| e.to_string())?;
    let run = runs.get_mut(&id).ok_or("Run not found")?;
    if !run.finished {
        if let Some(status) = run.child.try_wait().map_err(|e| e.to_string())? {
            run.finished = true;
            run.code = status.code();
        }
    }
    let output: Vec<u8> = run.output.lock().map_err(|e| e.to_string())?.iter().copied().collect();
    Ok(Snapshot { output: String::from_utf8_lossy(&output).into_owned(), code: run.code, finished: run.finished })
}
#[tauri::command]
pub async fn run_stop(state: State<'_, Runs>, id: String) -> Result<(), String> {
    let runs = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut map = runs.0.lock().map_err(|e| e.to_string())?;
        let run = map.get_mut(&id).ok_or("Run not found")?;
        if !run.finished { stop_child(&mut run.child); run.finished = true; run.code = run.child.try_wait().ok().flatten().and_then(|s| s.code()); }
        Ok(())
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn run_release(state: State<'_, Runs>, id: String) -> Result<(), String> {
    let mut runs = state.0.lock().map_err(|e| e.to_string())?;
    if runs.get(&id).is_some_and(|r| r.finished) { runs.remove(&id); Ok(()) }
    else { Err("Stop the run before closing it".into()) }
}
#[tauri::command]
pub fn run_secret_set(reference: String, value: String) -> Result<(), String> {
    if value.is_empty() { return Err("Secret must not be empty".into()); }
    credential(&reference)?.set_password(&value).map_err(|_| "Unable to save system credential".into())
}
#[tauri::command]
pub fn run_secret_delete(reference: String) -> Result<(), String> {
    credential(&reference)?.delete_credential().map_err(|_| "Unable to delete system credential".into())
}

const MANAGERS: [&str; 4] = ["npm", "pnpm", "yarn", "bun"];
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageInfo {
    path: String,
    scripts: Vec<String>,
    manager: Option<String>,
    available: Vec<String>,
}
fn manager_available(name: &str) -> bool {
    #[cfg(windows)]
    { executable_path(name).is_file() }
    #[cfg(not(windows))]
    {
        std::env::var_os("PATH").is_some_and(|paths| std::env::split_paths(&paths).any(|dir| dir.join(name).is_file()))
    }
}
fn package_info(root: &Path, path: &str) -> Result<PackageInfo, String> {
    let relative = Path::new(path);
    if relative.file_name().and_then(|n| n.to_str()) != Some("package.json") {
        return Err("Expected a package.json path".into());
    }
    let file = super::checked_file(root, path)?;
    if fs::metadata(&file).map_err(|e| e.to_string())?.len() > 2 * 1024 * 1024 {
        return Err("Package file is too large".into());
    }
    let value: serde_json::Value = serde_json::from_slice(&fs::read(file).map_err(|e| e.to_string())?)
        .map_err(|_| "Invalid package.json".to_string())?;
    let object = value.as_object().ok_or("Invalid package.json")?;
    let mut scripts: Vec<String> = object.get("scripts").and_then(|s| s.as_object()).into_iter()
        .flat_map(|s| s.iter()).filter(|(k, v)| !k.is_empty() && !k.starts_with('-') && v.is_string())
        .map(|(k, _)| k.clone()).collect();
    scripts.sort();
    let declared = object.get("packageManager").and_then(|v| v.as_str())
        .and_then(|s| s.split('@').next()).filter(|s| MANAGERS.contains(s));
    let mut candidates = Vec::new();
    let mut dir = root.join(relative.parent().unwrap_or(Path::new("")));
    loop {
        for (manager, files) in [
            ("npm", &["package-lock.json", "npm-shrinkwrap.json"][..]),
            ("pnpm", &["pnpm-lock.yaml"][..]), ("yarn", &["yarn.lock"][..]),
            ("bun", &["bun.lock", "bun.lockb"][..]),
        ] {
            if files.iter().any(|f| dir.join(f).is_file()) && !candidates.contains(&manager) { candidates.push(manager); }
        }
        if dir == root || !dir.pop() { break; }
    }
    let available: Vec<String> = MANAGERS.iter().filter(|m| manager_available(m)).map(|m| m.to_string()).collect();
    let detected = declared.or_else(|| if candidates.len() == 1 { Some(candidates[0]) }
        else if candidates.is_empty() { Some("npm") } else { None });
    let manager = detected.filter(|m| available.iter().any(|a| a == m)).map(str::to_string);
    Ok(PackageInfo { path: path.into(), scripts, manager, available })
}
pub(crate) fn package_command(path: &str, package_path: &str, script: &str, manager: &str) -> Result<(PathBuf, PathBuf), String> {
    let root = super::root(path)?;
    if fs::canonicalize(&root).map_err(|e| e.to_string())? != fs::canonicalize(path).map_err(|e| e.to_string())? {
        return Err("Expected the active worktree root".into());
    }
    let info = package_info(&root, package_path)?;
    if !MANAGERS.contains(&manager) || !info.available.iter().any(|m| m == manager) || !info.scripts.iter().any(|s| s == script) {
        return Err("Script or package manager is unavailable".into());
    }
    #[cfg(windows)]
    if !script.chars().all(|c| c.is_alphanumeric() || " :._-/@+".contains(c)) {
        return Err("Script name contains characters unsupported by the Windows terminal launcher".into());
    }
    let cwd = Path::new(package_path).parent().unwrap_or(Path::new("."));
    let cwd = working_dir(&root, &cwd.to_string_lossy())?;
    // PowerShell and cmd launchers do not treat Windows verbatim drive paths as a local cwd.
    #[cfg(windows)]
    let cwd = {
        let text = cwd.to_string_lossy();
        match text.strip_prefix(r"\\?\") {
            Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
            _ => cwd.clone(),
        }
    };
    #[cfg(windows)]
    let executable = executable_path(manager);
    #[cfg(not(windows))]
    let executable = PathBuf::from(manager);
    Ok((cwd, executable))
}
#[tauri::command]
pub async fn run_package_info(path: String, package_path: String) -> Result<PackageInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = super::root(&path)?;
        package_info(&root, &package_path)
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn run_package_start(state: State<'_, Runs>, id: String, path: String, package_path: String,
    script: String, manager: String) -> Result<(), String> {
    let runs = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = super::root(&path)?;
        let info = package_info(&root, &package_path)?;
        if !MANAGERS.contains(&manager.as_str()) || !info.available.contains(&manager) || !info.scripts.contains(&script) {
            return Err("Script or package manager is unavailable".into());
        }
        let cwd = Path::new(&package_path).parent().unwrap_or(Path::new(".")).to_string_lossy().to_string();
        runs.start(id, path, RunProfile { executable: manager, args: vec!["run".into(), script],
            cwd: if cwd.is_empty() { ".".into() } else { cwd }, env: HashMap::new(), secrets: HashMap::new() })
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn package_scripts_are_bounded_and_validated() {
        let dir = std::env::temp_dir().join(format!("branchdesk package {} {}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(dir.join("nested")).unwrap();
        fs::write(dir.join("nested/package.json"), r#"{"packageManager":"pnpm@9","scripts":{"dev server":"vite","ñ":"echo","-bad":"x","nested":{}}}"#).unwrap();
        let info = package_info(&dir, "nested/package.json").unwrap();
        assert_eq!(info.scripts, vec!["dev server", "ñ"]);
        assert!(package_info(&dir, "../package.json").is_err());
        fs::write(dir.join("nested/package.json"), "{invalid").unwrap();
        assert!(package_info(&dir, "nested/package.json").is_err());
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn package_options_keep_arguments_separate_and_reject_sensitive_environment() {
        let args = vec!["a b".into(), "ñ".into(), "--flag".into()];
        assert_eq!(package_arguments("test", "npm", args.clone(), &HashMap::new()).unwrap(),
            ["run", "test", "--", "a b", "ñ", "--flag"]);
        assert_eq!(package_arguments("test", "pnpm", args, &HashMap::new()).unwrap(),
            ["run", "test", "a b", "ñ", "--flag"]);
        for key in ["API_TOKEN", "branchdesk_args"] {
            assert!(package_arguments("test", "npm", vec![], &HashMap::from([(key.into(), "value".into())])).is_err());
        }
    }

    #[test]
    fn runs_in_own_worktree_and_stops() {
        let base = std::env::temp_dir().join(format!("branchdesk run test {} {}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&base).unwrap();
        let paths = [base.join("work tree A"), base.join("work tree B")];
        for path in &paths {
            fs::create_dir_all(path.join("sub dir")).unwrap();
            assert!(super::super::background_command("git").arg("init").arg(path).output().unwrap().status.success());
        }
        let runs = Runs::default();
        for (i, path) in paths.iter().enumerate() {
            #[cfg(windows)]
            let (exe, args) = ("cmd.exe", vec!["/C".into(), "cd".into()]);
            #[cfg(unix)]
            let (exe, args) = ("sh", vec!["-c".into(), "pwd".into()]);
            runs.start(format!("run-{i}"), path.to_string_lossy().into_owned(), RunProfile {
                executable: exe.into(), args, cwd: "sub dir".into(), env: HashMap::new(), secrets: HashMap::new()
            }).unwrap();
        }
        for (i, path) in paths.iter().enumerate() {
            let mut complete = false;
            for _ in 0..100 {
                {
                    let mut map = runs.0.lock().unwrap();
                    let run = map.get_mut(&format!("run-{i}")).unwrap();
                    if run.child.try_wait().unwrap().is_some() {
                        let output = String::from_utf8_lossy(&run.output.lock().unwrap().iter().copied().collect::<Vec<_>>()).into_owned();
                        if output.contains("sub dir") {
                            assert!(output.contains(path.file_name().unwrap().to_str().unwrap()));
                            complete = true; break;
                        }
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            assert!(complete);
        }
        #[cfg(windows)]
        let (exe, args) = ("powershell.exe", vec!["-NoProfile".into(), "-Command".into(), "Start-Sleep -Seconds 30".into()]);
        #[cfg(unix)]
        let (exe, args) = ("sh", vec!["-c".into(), "sleep 30".into()]);
        runs.start("stop".into(), paths[0].to_string_lossy().into_owned(), RunProfile {
            executable: exe.into(), args, cwd: ".".into(), env: HashMap::new(), secrets: HashMap::new()
        }).unwrap();
        runs.close_all();
        assert!(runs.0.lock().unwrap().is_empty());
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn validates_environment_and_paths() {
        let dir = std::env::temp_dir();
        assert!(working_dir(&dir, ".").is_ok());
        assert!(working_dir(&dir, "../").is_err());
        assert!(working_dir(&dir, dir.to_str().unwrap()).is_err());
        let mut p = RunProfile { executable: "echo".into(), args: vec![], cwd: ".".into(), env: HashMap::new(), secrets: HashMap::new() };
        assert!(validate(&p).is_ok());
        p.env.insert("API_TOKEN".into(), "x".into());
        assert!(validate(&p).is_err());
        p.env.clear(); p.secrets.insert("API_TOKEN".into(), "my-token".into());
        assert!(validate(&p).is_ok());
    }
}
