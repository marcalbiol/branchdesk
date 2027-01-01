use base64::{engine::general_purpose::STANDARD,Engine};
use serde_json::{json,Value};
use std::{fs::File,io::Read,path::Path};
use super::{git,project_files,revisions,run};

const LIMIT:usize=8*1024*1024;
fn mime(bytes:&[u8])->Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {Some("image/png")}
    else if bytes.starts_with(&[0xff,0xd8,0xff]) {Some("image/jpeg")}
    else if bytes.starts_with(b"GIF87a")||bytes.starts_with(b"GIF89a") {Some("image/gif")}
    else if bytes.len()>=12 && &bytes[..4]==b"RIFF" && &bytes[8..12]==b"WEBP" {Some("image/webp")}
    else if bytes.starts_with(b"%PDF-") {Some("application/pdf")}
    else {None}
}
fn complete(kind:&str,bytes:&[u8])->bool {
    let tail=&bytes[bytes.len().saturating_sub(1024)..];
    match kind {
        "image/png"=>bytes.ends_with(b"IEND\xaeB\x60\x82"),
        "image/jpeg"=>tail.windows(2).any(|w|w==[0xff,0xd9]),
        "image/gif"=>bytes.last()==Some(&0x3b),
        "image/webp"=>bytes.len()>=12 && u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize+8<=bytes.len(),
        "application/pdf"=>tail.windows(5).any(|w|w==b"%%EOF"),
        _=>false,
    }
}
pub fn preview(repo:&Path,path:&str,options:&str)->Result<Value,String> {
    let options:Value=serde_json::from_str(options).map_err(|e|e.to_string())?;
    project_files::authorize(path,options["showHidden"].as_bool().unwrap_or(false),
        options["sensitiveConfirmed"].as_bool().unwrap_or(false))?;
    if path.is_empty() || Path::new(path).components().any(|c| !matches!(c,std::path::Component::Normal(n) if !n.eq_ignore_ascii_case(".git"))) {
        return Err("Invalid project path".into());
    }
    let bytes=if let Some(revision)=options["revision"].as_str() {
        let hash=revisions::commit(repo,revision)?;
        let entry=run(repo,&["--literal-pathspecs","ls-tree","-z",&hash,"--",path])?;
        if !entry.starts_with(b"100644 blob ")&&!entry.starts_with(b"100755 blob ") {return Err("Revision file is unavailable".into());}
        let object=format!("{hash}:{path}");
        let size:usize=git(repo,&["cat-file","-s",&object])?.trim().parse().map_err(|_|"Invalid file size")?;
        if size>LIMIT {return Err("Media exceeds the 8 MiB preview limit".into());}
        run(repo,&["cat-file","blob",&object])?
    }else{
        let file=File::open(project_files::checked_path(repo,path)?).map_err(|e|e.to_string())?;
        if !file.metadata().map_err(|e|e.to_string())?.is_file() {return Err("Not a regular file".into());}
        let mut bytes=Vec::new();
        file.take((LIMIT+1) as u64).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
        bytes
    };
    if bytes.len()>LIMIT {return Err("Media exceeds the 8 MiB preview limit".into());}
    let kind=mime(&bytes).ok_or("Unsupported or damaged media file")?;
    if !complete(kind,&bytes) {return Err("Media file is incomplete or damaged".into());}
    Ok(json!({"mime":kind,"size":bytes.len(),"data":format!("data:{kind};base64,{}",STANDARD.encode(bytes))}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognizes_only_passive_supported_formats() {
        assert_eq!(mime(b"%PDF-1.7"),Some("application/pdf"));
        assert_eq!(mime(b"GIF89a"),Some("image/gif"));
        assert_eq!(mime(b"RIFFxxxxWEBP"),Some("image/webp"));
        assert_eq!(mime(b"<svg><script/></svg>"),None);
        assert_eq!(mime(b"broken"),None);
        assert!(!complete("application/pdf",b"%PDF-1.7"));
        assert!(complete("application/pdf",b"%PDF-1.7\n%%EOF"));
    }
}
