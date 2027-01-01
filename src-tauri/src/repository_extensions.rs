use super::{git,history_actions};
use serde_json::{json,Value};
use std::{fs,path::{Component,Path}};

fn safe_path(path:&str)->bool {
    !path.is_empty()&&!path.contains('\0')&&Path::new(path).components().all(|c|matches!(c,Component::Normal(_)))
}
fn submodules(repo:&Path)->Result<Vec<Value>,String> {
    let raw=git(repo,&["ls-files","--stage","-z"])?;
    let mut result=Vec::new();
    for record in raw.split('\0').filter(|s|!s.is_empty()) {
        let Some((meta,path))=record.split_once('\t') else {continue};
        let fields:Vec<_>=meta.split_whitespace().collect();
        if fields.len()!=3||fields[0]!="160000"||fields[2]!="0"||!safe_path(path) {continue;}
        let target=repo.join(path);
        let initialized=target.canonicalize().ok().zip(repo.canonicalize().ok()).is_some_and(|(p,r)|p.starts_with(r)) &&
            git(&target,&["rev-parse","--show-toplevel"]).ok().and_then(|p|Path::new(p.trim()).canonicalize().ok())==target.canonicalize().ok();
        let head=if initialized {git(&target,&["rev-parse","HEAD"]).unwrap_or_default().trim().to_owned()}else{String::new()};
        let dirty=initialized&&git(&target,&["status","--porcelain","--untracked-files=all","--ignored"]).map_or(true,|s|!s.is_empty());
        result.push(json!({"path":path,"expected":fields[1],"head":head,"initialized":initialized,"dirty":dirty}));
    }
    Ok(result)
}
fn clean(repo:&Path)->Result<(),String> {
    if !history_actions::in_progress(repo).is_empty()||!git(repo,&["status","--porcelain","--untracked-files=all"])?.is_empty() {
        return Err("Finish the current operation and save local changes first".into());
    }
    Ok(())
}
fn flow_config(repo:&Path)->Value {
    let config=|key:&str,fallback:&str|git(repo,&["config","--get",key]).ok().map(|s|s.trim().to_owned()).filter(|s|!s.is_empty()).unwrap_or_else(||fallback.into());
    let main=if git(repo,&["show-ref","--verify","refs/heads/main"]).is_ok(){"main"}else{"master"};
    json!({"main":config("gitflow.branch.master",main),"develop":config("gitflow.branch.develop","develop"),
        "feature":config("gitflow.prefix.feature","feature/"),"release":config("gitflow.prefix.release","release/"),
        "hotfix":config("gitflow.prefix.hotfix","hotfix/")})
}
fn branch(repo:&Path,name:&str)->Result<(),String> {
    if name.is_empty()||name.starts_with('-')||name.contains(['\n','\r','\0']) {return Err("Invalid branch name".into());}
    git(repo,&["check-ref-format",&format!("refs/heads/{name}")])?;Ok(())
}
fn existing(repo:&Path,name:&str)->Result<(),String> {
    branch(repo,name)?;git(repo,&["show-ref","--verify",&format!("refs/heads/{name}")])?;Ok(())
}
pub fn run(repo:&Path,action:&str,arg:&str,payload:&str)->Result<Value,String> {
    if action=="extensions_status" {
        let lfs=git(repo,&["lfs","version"]).ok();
        let files=if lfs.is_some(){git(repo,&["lfs","ls-files","--json"]).ok().and_then(|s|serde_json::from_str::<Value>(&s).ok())}else{None};
        return Ok(json!({"submodules":submodules(repo)?,"lfsVersion":lfs.map(|s|s.trim().to_owned()),"lfsFiles":files,"flow":flow_config(repo),"branch":git(repo,&["branch","--show-current"])?.trim()}));
    }
    let data:Value=serde_json::from_str(payload).map_err(|_|"Explicit confirmation is required")?;
    if data["confirmed"].as_bool()!=Some(true) {return Err("Explicit confirmation is required".into());}
    match action {
        "submodule_update"=>{
            let entry=submodules(repo)?.into_iter().find(|e|e["path"]==arg).ok_or("Unknown submodule")?;
            if entry["dirty"]==true {return Err("Submodule has local changes".into());}
            let target=repo.join(arg);
            if entry["initialized"]==false && target.is_dir() && fs::read_dir(&target).map_err(|e|e.to_string())?.next().is_some() {
                return Err("Uninitialized submodule directory is not empty".into());
            }
            git(repo,&["--literal-pathspecs","submodule","update","--init","--checkout","--",arg])?;
        },
        "lfs_fetch"|"lfs_pull"=>{
            if git(repo,&["lfs","version"]).is_err() {return Err("Git LFS is not installed".into());}
            if action=="lfs_pull" {clean(repo)?;}
            git(repo,&["lfs",if action=="lfs_fetch" {"fetch"}else{"pull"}])?;
        },
        "flow_start"=>{
            clean(repo)?;let kind=data["kind"].as_str().ok_or("Missing flow type")?;
            if !matches!(kind,"feature"|"release"|"hotfix") {return Err("Invalid flow type".into());}
            let name=data["name"].as_str().ok_or("Missing branch name")?;
            let config=flow_config(repo);let prefix=config[kind].as_str().ok_or("Invalid flow prefix")?;
            let target=format!("{prefix}{name}");branch(repo,&target)?;
            let base=config[if kind=="hotfix" {"main"}else{"develop"}].as_str().ok_or("Invalid base branch")?;
            existing(repo,base)?;git(repo,&["switch","-c",&target,base])?;
        },
        "flow_finish"=>{
            clean(repo)?;let kind=data["kind"].as_str().ok_or("Missing flow type")?;
            if !matches!(kind,"feature"|"release"|"hotfix") {return Err("Invalid flow type".into());}
            let config=flow_config(repo);let current=git(repo,&["branch","--show-current"])?;let current=current.trim();
            let prefix=config[kind].as_str().ok_or("Invalid flow prefix")?;
            if !current.starts_with(prefix)||current==prefix {return Err("Current branch does not match the selected flow type".into());}
            let targets:Vec<&str>=if kind=="feature" {vec![config["develop"].as_str().unwrap()]} else {
                vec![config["main"].as_str().unwrap(),config["develop"].as_str().unwrap()]};
            if targets.iter().any(|target|*target==current)||targets.windows(2).any(|w|w[0]==w[1]) {
                return Err("Flow base branches must be distinct from the current branch".into());
            }
            for target in &targets {existing(repo,target)?;}
            let tag=if kind!="feature" {
                let tag=data["tag"].as_str().ok_or("A release tag is required")?;
                if tag.is_empty()||tag.starts_with('-')||tag.contains(['\n','\r','\0']) {return Err("Invalid tag".into());}
                git(repo,&["check-ref-format",&format!("refs/tags/{tag}")])?;
                if git(repo,&["show-ref","--verify",&format!("refs/tags/{tag}")]).is_ok(){return Err("Tag already exists".into());}
                Some(tag)
            }else{None};
            for (i,target) in targets.iter().enumerate() {
                git(repo,&["switch","--",target])?;
                git(repo,&["merge","--no-ff","--no-edit","--",current]).map_err(|e|format!("Merge needs attention on {target}. {e}"))?;
                if i==0 {if let Some(tag)=tag {git(repo,&["tag","-a","-m",tag,"--",tag])?;}}
            }
        },
        _=>return Err("Unsupported repository extension action".into()),
    }
    Ok(json!({"success":true}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime,UNIX_EPOCH};
    struct Repo(std::path::PathBuf);
    impl Repo {
        fn new()->Self {
            let path=std::env::temp_dir().join(format!("branchdesk-extensions-{}-{}",std::process::id(),
                SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
            fs::create_dir_all(&path).unwrap();
            git(&path,&["init","-b","main"]).unwrap();
            git(&path,&["config","user.name","Test"]).unwrap();git(&path,&["config","user.email","test@example.invalid"]).unwrap();
            fs::write(path.join("file"),"base").unwrap();git(&path,&["add","."]).unwrap();git(&path,&["commit","-m","base"]).unwrap();
            Self(path)
        }
    }
    impl Drop for Repo {fn drop(&mut self){let _=fs::remove_dir_all(&self.0);}}
    #[test]
    fn flow_requires_confirmation_and_preserves_feature_branch() {
        let repo=Repo::new();git(&repo.0,&["branch","develop"]).unwrap();
        assert!(run(&repo.0,"flow_start","",r#"{"kind":"feature","name":"demo"}"#).is_err());
        run(&repo.0,"flow_start","",r#"{"confirmed":true,"kind":"feature","name":"demo"}"#).unwrap();
        fs::write(repo.0.join("file"),"changed").unwrap();
        assert!(run(&repo.0,"flow_finish","",r#"{"confirmed":true,"kind":"feature"}"#).is_err());
        git(&repo.0,&["commit","-am","feature"]).unwrap();
        run(&repo.0,"flow_finish","",r#"{"confirmed":true,"kind":"feature"}"#).unwrap();
        assert_eq!(git(&repo.0,&["branch","--show-current"]).unwrap().trim(),"develop");
        assert!(existing(&repo.0,"feature/demo").is_ok());
    }
    #[test]
    fn submodule_status_and_update_preserve_nested_changes() {
        let parent=Repo::new();let child=Repo::new();
        git(&parent.0,&["-c","protocol.file.allow=always","submodule","add","--",&child.0.to_string_lossy(),"nested"]).unwrap();
        git(&parent.0,&["commit","-am","submodule"]).unwrap();
        let status=submodules(&parent.0).unwrap();assert_eq!(status[0]["initialized"],true);
        fs::write(parent.0.join("nested/file"),"local").unwrap();
        assert_eq!(submodules(&parent.0).unwrap()[0]["dirty"],true);
        assert!(run(&parent.0,"submodule_update","nested",r#"{"confirmed":true}"#).is_err());
        assert_eq!(fs::read_to_string(parent.0.join("nested/file")).unwrap(),"local");
    }
}
