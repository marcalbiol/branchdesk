use reqwest::{Client,StatusCode,Url};
use serde_json::{json,Value};
use std::time::Duration;

fn provider_base(provider:&str,raw:&str)->Result<Url,String> {
    if !matches!(provider,"github"|"bitbucket"|"gitea") {return Err("Unsupported hosting provider".into());}
    let url=Url::parse(raw).map_err(|_|"Invalid provider API URL")?;
    if url.scheme()!="https" || url.host_str().is_none() || !url.username().is_empty() ||
        url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("Provider API URL must use HTTPS without credentials, query or fragment".into());
    }
    Ok(url)
}
fn entry(provider:&str,base:&str,account:&str)->Result<keyring::Entry,String> {
    let url=provider_base(provider,base)?;
    if account.is_empty() || account.len()>128 || !account.chars().all(|c|c.is_ascii_alphanumeric() || "-_.@".contains(c)) {
        return Err("Invalid hosting account name".into());
    }
    keyring::Entry::new(&format!("Branchdesk hosting {provider} {}",url.as_str().trim_end_matches('/')),account)
        .map_err(|_|"System credential store unavailable".into())
}
fn segment(s:&str)->bool {
    !s.is_empty() && s.len()<=200 && s!="." && s!=".." && s.bytes().all(|c|c.is_ascii_alphanumeric() || b"-_.".contains(&c))
}
fn endpoint(provider:&str,base:&str,owner:&str,repo:&str,resource:&str,id:Option<u64>)->Result<Url,String> {
    let mut url=provider_base(provider,base)?;
    if !segment(owner)||!segment(repo) {return Err("Invalid repository name".into());}
    let mut parts:Vec<String>=if provider=="bitbucket" {vec!["repositories".into(),owner.into(),repo.into()]}
        else {vec!["repos".into(),owner.into(),repo.into()]};
    let pulls=if provider=="bitbucket" {"pullrequests"} else {"pulls"};
    match resource {
        "pulls"=>parts.push(pulls.into()),
        "reviews"=>{
            let id=id.filter(|id|*id>0).ok_or("A pull request number is required")?;
            parts.extend([pulls.into(),id.to_string(),if provider=="bitbucket" {"activity"} else {"reviews"}.into()]);
        },
        "actions"=>if provider=="bitbucket" {parts.push("pipelines".into())}
            else {parts.extend(["actions".into(),"runs".into()])},
        "issues"=>parts.push("issues".into()),
        _=>return Err("Unsupported hosting resource".into()),
    }
    {let mut path=url.path_segments_mut().map_err(|_|"Invalid provider API URL")?;
        path.pop_if_empty();for part in parts {path.push(&part);}}
    if resource=="pulls" {
        let mut query=url.query_pairs_mut();
        if provider=="bitbucket" {for state in ["OPEN","MERGED","DECLINED"] {query.append_pair("state",state);}}
        else {query.append_pair("state","all");}
    }
    Ok(url)
}
fn response_error(status:StatusCode,remaining:Option<&str>)->String {
    if status==StatusCode::TOO_MANY_REQUESTS || (status==StatusCode::FORBIDDEN && remaining==Some("0")) {
        "Provider rate limit reached. Try again later.".into()
    }else if matches!(status,StatusCode::UNAUTHORIZED|StatusCode::FORBIDDEN) {
        "Provider denied access. Check the selected account and permissions.".into()
    }else if status==StatusCode::NOT_FOUND {"Repository or resource not found, or access denied.".into()}
    else {format!("Provider request failed ({status}).")}
}
async fn fetch(client:&Client,url:Url,provider:&str,token:&str)->Result<Value,String> {
    let request=client.get(url).header("Accept","application/json");
    let request=if provider=="gitea" {request.header("Authorization",format!("token {token}"))} else {request.bearer_auth(token)};
    let mut response=request.send().await.map_err(|_|"Cannot connect to hosting provider")?;
    let remaining=response.headers().get("x-ratelimit-remaining").and_then(|v|v.to_str().ok()).map(str::to_owned);
    if !response.status().is_success() {return Err(response_error(response.status(),remaining.as_deref()));}
    const LIMIT:usize=4*1024*1024;
    if response.content_length().is_some_and(|n|n>LIMIT as u64) {return Err("Provider response exceeds the size limit".into());}
    let mut bytes=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|"Cannot read provider response")? {
        if bytes.len()+chunk.len()>LIMIT {return Err("Provider response exceeds the size limit".into());}
        bytes.extend_from_slice(&chunk);
    }
    let data:Value=serde_json::from_slice(&bytes).map_err(|_|"Invalid provider response")?;
    Ok(json!({"data":data,"rateLimitRemaining":remaining}))
}
#[tauri::command]
pub fn hosting_account_set(provider:String,base:String,account:String,token:String)->Result<(),String> {
    if token.trim().is_empty() || token.len()>4096 || token.chars().any(char::is_control) {return Err("Invalid token".into());}
    entry(&provider,&base,&account)?.set_password(&token).map_err(|_|"Cannot save provider credential".into())
}
#[tauri::command]
pub fn hosting_account_delete(provider:String,base:String,account:String)->Result<(),String> {
    entry(&provider,&base,&account)?.delete_credential().map_err(|_|"Cannot delete provider credential".into())
}
#[tauri::command]
pub async fn hosting_request(provider:String,base:String,account:String,owner:String,repo:String,resource:String,id:Option<u64>)->Result<Value,String> {
    let url=endpoint(&provider,&base,&owner,&repo,&resource,id)?;
    let token=entry(&provider,&base,&account)?.get_password().map_err(|_|"Hosting account credential unavailable")?;
    let client=Client::builder().user_agent("Branchdesk").redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20)).build().map_err(|_|"Cannot initialize provider connection")?;
    fetch(&client,url,&provider,&token).await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn endpoints_validate_hosts_paths_and_resources() {
        assert_eq!(endpoint("github","https://api.github.com","owner","repo","reviews",Some(42)).unwrap().as_str(),
            "https://api.github.com/repos/owner/repo/pulls/42/reviews");
        assert_eq!(endpoint("bitbucket","https://api.bitbucket.org/2.0","o","r","pulls",None).unwrap().as_str(),
            "https://api.bitbucket.org/2.0/repositories/o/r/pullrequests?state=OPEN&state=MERGED&state=DECLINED");
        assert!(endpoint("gitea","https://git.example/api/v1","..","r","issues",None).is_err());
        assert!(endpoint("github","http://example.org","o","r","issues",None).is_err());
        assert!(endpoint("github","https://user:pass@example.org","o","r","issues",None).is_err());
        assert!(endpoint("github","https://api.github.com","o","r","reviews",None).is_err());
        assert!(response_error(StatusCode::FORBIDDEN,Some("0")).contains("rate limit"));
        assert!(response_error(StatusCode::UNAUTHORIZED,None).contains("permissions"));
    }
    #[test]
    fn provider_responses_handle_permissions_and_json_without_exposing_tokens() {
        use std::{io::{Read,Write},net::TcpListener};
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();let address=listener.local_addr().unwrap();
        let server=std::thread::spawn(move || {
            let (mut stream,_)=listener.accept().unwrap();let mut buf=[0;4096];let n=stream.read(&mut buf).unwrap();
            assert!(String::from_utf8_lossy(&buf[..n]).to_lowercase().contains("authorization: bearer test-token"));
            stream.write_all(b"HTTP/1.1 403 Forbidden\r\nx-ratelimit-remaining: 0\r\ncontent-length: 0\r\nconnection: close\r\n\r\n").unwrap();
        });
        let runtime=tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let error=runtime.block_on(fetch(&Client::new(),Url::parse(&format!("http://{address}/")).unwrap(),"github","test-token")).unwrap_err();
        server.join().unwrap();assert!(error.contains("rate limit"));assert!(!error.contains("test-token"));
    }
}
