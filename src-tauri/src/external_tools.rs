use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct ToolConfig { executable:String, args:Vec<String> }

fn arguments(config:&ToolConfig, file:&str, line:u32, root:&str, url:&str) -> Result<Vec<String>,String> {
    if config.executable.trim().is_empty() || config.executable.contains('\0') || config.args.len()>64 ||
        config.args.iter().any(|a| a.contains('\0') || a.len()>4096) {
        return Err("Invalid external tool configuration".into());
    }
    Ok(config.args.iter().map(|arg| arg.replace("{file}",file).replace("{line}",&line.to_string())
        .replace("{root}",root).replace("{url}",url)).collect())
}
#[tauri::command]
pub fn open_external_editor(path:String, file:String, line:u32, config:ToolConfig) -> Result<(),String> {
    let root=super::root(&path)?;
    if super::project_files::sensitive_path(&file) { return Err("Sensitive files cannot be opened externally".into()); }
    let target=super::checked_file(&root,&file)?;
    let args=arguments(&config,&target.to_string_lossy(),line.max(1),&root.to_string_lossy(),"")?;
    super::background_command(&config.executable).args(args).current_dir(root).spawn()
        .map(|_|()).map_err(|e|format!("Cannot start editor: {e}"))
}
#[tauri::command]
pub fn open_external_browser(url:String, config:ToolConfig) -> Result<(),String> {
    let parsed=tauri::Url::parse(&url).map_err(|_|"Invalid browser URL")?;
    if !matches!(parsed.scheme(),"http"|"https") || parsed.host_str().is_none() ||
        !parsed.username().is_empty() || parsed.password().is_some() || url.chars().any(char::is_control) {
        return Err("Only HTTP(S) URLs without credentials are supported".into());
    }
    if !config.executable.trim().is_empty() {
        let args=arguments(&config,"",1,"",&url)?;
        return super::background_command(&config.executable).args(args).spawn()
            .map(|_|()).map_err(|e|format!("Cannot start browser: {e}"));
    }
    #[cfg(windows)]
    let mut command={let mut c=super::background_command("rundll32");c.arg("url.dll,FileProtocolHandler");c};
    #[cfg(target_os="macos")]
    let mut command=super::background_command("open");
    #[cfg(all(unix,not(target_os="macos")))]
    let mut command=super::background_command("xdg-open");
    command.arg(url).spawn().map(|_|()).map_err(|e|format!("Cannot open browser: {e}"))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn arguments_preserve_spaces_as_single_arguments() {
        let config=ToolConfig{executable:"editor".into(),args:vec!["{file}".into(),"{line}".into(),"{root}".into()]};
        assert_eq!(arguments(&config,"C:/my repo/a b.rs",12,"C:/my repo","").unwrap(),
            vec!["C:/my repo/a b.rs","12","C:/my repo"]);
    }
}
