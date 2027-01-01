use reqwest::{Client,Method,StatusCode,Url};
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
        "detail"|"commits"|"files"|"diff"|"checks"=>{
            let id=id.filter(|id|*id>0).ok_or("A pull request number is required")?;
            parts.push(pulls.into());
            parts.push(if resource=="diff"&&provider=="gitea" {format!("{id}.diff")} else {id.to_string()});
            match resource {
                "commits"=>parts.push("commits".into()),
                "files"=>parts.push(if provider=="bitbucket" {"diffstat"} else {"files"}.into()),
                "diff" if provider=="bitbucket"=>parts.push("diff".into()),
                "checks" if provider=="bitbucket"=>parts.push("statuses".into()),
                _=>{}
            }
        },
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
    if resource=="diff" {return fetch_diff(&client,url,&provider,&token).await;}
    if resource=="checks"&&provider!="bitbucket" {
        let detail=fetch(&client,endpoint(&provider,&base,&owner,&repo,"detail",id)?,&provider,&token).await?;
        let sha=detail["data"]["head"]["sha"].as_str().filter(|s|s.len()==40&&s.bytes().all(|c|c.is_ascii_hexdigit()))
            .ok_or("Pull request head revision is unavailable")?;
        let mut status=endpoint(&provider,&base,&owner,&repo,"issues",None)?;
        status.path_segments_mut().map_err(|_|"Invalid provider API URL")?.pop().push("commits").push(sha).push("status");
        let mut result=fetch(&client,status,&provider,&token).await?;
        if provider=="github" {
            let mut checks=endpoint(&provider,&base,&owner,&repo,"issues",None)?;
            checks.path_segments_mut().map_err(|_|"Invalid provider API URL")?.pop().push("commits").push(sha).push("check-runs");
            let runs=fetch(&client,checks,&provider,&token).await?;
            if let Some(items)=runs["data"]["check_runs"].as_array() {
                let statuses=result["data"]["statuses"].as_array().cloned().unwrap_or_default();
                let mut combined=statuses;combined.extend(items.iter().cloned());
                result["data"]["statuses"]=json!(combined);
            }
        }
        return Ok(result);
    }
    fetch(&client,url,&provider,&token).await
}

fn authenticated(request:reqwest::RequestBuilder,provider:&str,token:&str)->reqwest::RequestBuilder {
    if provider=="gitea" {request.header("Authorization",format!("token {token}"))} else {request.bearer_auth(token)}
}
async fn fetch_diff(client:&Client,mut url:Url,provider:&str,token:&str)->Result<Value,String> {
    let origin=url.origin();
    for attempt in 0..2 {
        let accept=if provider=="github" {"application/vnd.github.diff"} else {"text/plain"};
        let response=authenticated(client.get(url.clone()).header("Accept",accept),provider,token)
            .send().await.map_err(|_|"Cannot connect to hosting provider")?;
        if response.status().is_redirection()&&attempt==0 {
            let location=response.headers().get("location").and_then(|v|v.to_str().ok()).ok_or("Invalid provider redirect")?;
            let next=url.join(location).map_err(|_|"Invalid provider redirect")?;
            if next.origin()!=origin {return Err("Provider redirected outside its API origin".into());}
            url=next;continue;
        }
        if !response.status().is_success() {return Err(response_error(response.status(),None));}
        return read_text(response).await.map(|diff|json!({"data":diff}));
    }
    Err("Too many provider redirects".into())
}
async fn read_text(mut response:reqwest::Response)->Result<String,String> {
    const LIMIT:usize=4*1024*1024;
    if response.content_length().is_some_and(|n|n>LIMIT as u64) {return Err("Provider response exceeds the size limit".into());}
    let mut bytes=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|"Cannot read provider response")? {
        if bytes.len()+chunk.len()>LIMIT {return Err("Provider response exceeds the size limit".into());}
        bytes.extend_from_slice(&chunk);
    }
    String::from_utf8(bytes).map_err(|_|"Invalid provider response".into())
}
fn review_request(provider:&str,base:&str,owner:&str,repo:&str,id:u64,action:&str,body:&str)->Result<(Url,Method,Value),String> {
    if id==0 || body.len()>65536 || body.contains('\0') {return Err("Invalid review request".into());}
    if !matches!(action,"comment"|"approve"|"request_changes"|"merge") {return Err("Unsupported review action".into());}
    if (action=="comment"||(action=="request_changes"&&provider!="bitbucket"))&&body.trim().is_empty() {return Err("A review message is required".into());}
    let mut url=endpoint(provider,base,owner,repo,"detail",Some(id))?;
    let (method,payload)=match (provider,action) {
        ("github","merge")=>(Method::PUT,json!({})),
        ("gitea","merge")=>(Method::POST,json!({"do":"merge"})),
        (_,"merge")=>(Method::POST,json!({})),
        ("bitbucket","comment")=>(Method::POST,json!({"content":{"raw":body}})),
        ("bitbucket",_) =>(Method::POST,json!({})),
        ("gitea","comment")=>(Method::POST,json!({"body":body})),
        ("github",_) =>(Method::POST,json!({"event":if action=="approve" {"APPROVE"} else {"REQUEST_CHANGES"},"body":body})),
        ("gitea",_) =>(Method::POST,json!({"event":if action=="approve" {"APPROVED"} else {"REQUEST_CHANGES"},"body":body})),
        _=>return Err("Unsupported provider".into()),
    };
    if action=="merge" {url.path_segments_mut().map_err(|_|"Invalid provider API URL")?.push("merge");}
    else if provider=="bitbucket" {
        url.path_segments_mut().map_err(|_|"Invalid provider API URL")?.push(match action {"comment"=>"comments","approve"=>"approve",_=>"request-changes"});
        if action=="request_changes" {return Ok((url,method,json!({})));}
    }else if provider=="gitea"&&action=="comment" {
        url=endpoint(provider,base,owner,repo,"issues",None)?;
        url.path_segments_mut().map_err(|_|"Invalid provider API URL")?.extend([&id.to_string(),"comments"]);
    }else {url.path_segments_mut().map_err(|_|"Invalid provider API URL")?.push("reviews");
        if provider=="github"&&action=="comment" {return Ok((url,method,json!({"event":"COMMENT","body":body})));}}
    Ok((url,method,payload))
}
#[tauri::command]
pub async fn hosting_review(provider:String,base:String,account:String,owner:String,repo:String,id:u64,action:String,body:String,confirmed:bool)->Result<Value,String> {
    if !confirmed {return Err("Explicit confirmation is required".into());}
    let (url,method,payload)=review_request(&provider,&base,&owner,&repo,id,&action,&body)?;
    let token=entry(&provider,&base,&account)?.get_password().map_err(|_|"Hosting account credential unavailable")?;
    let client=Client::builder().user_agent("Branchdesk").redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(30)).build().map_err(|_|"Cannot initialize provider connection")?;
    let response=authenticated(client.request(method,url).header("Accept","application/json").json(&payload),&provider,&token)
        .send().await.map_err(|_|"Provider connection failed. Refresh the pull request before retrying; the action may have completed.")?;
    let remaining=response.headers().get("x-ratelimit-remaining").and_then(|v|v.to_str().ok()).map(str::to_owned);
    if !response.status().is_success() {return Err(response_error(response.status(),remaining.as_deref()));}
    if action=="merge" && provider=="github" {
        let data=read_text(response).await?;
        if serde_json::from_str::<Value>(&data).ok().and_then(|v|v["merged"].as_bool())==Some(false) {
            return Err("The provider could not merge this pull request".into());
        }
    }
    // A successful HTTP response may be empty. Do not retry writes on parsing errors.
    Ok(json!({"success":true}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn review_actions_use_provider_routes_and_require_messages() {
        let (url,method,body)=review_request("github","https://api.github.com","o","r",42,"comment","hello").unwrap();
        assert_eq!(url.path(),"/repos/o/r/pulls/42/reviews");assert_eq!(method,Method::POST);assert_eq!(body["event"],"COMMENT");
        let (url,method,_)=review_request("github","https://api.github.com","o","r",42,"merge","").unwrap();
        assert_eq!(url.path(),"/repos/o/r/pulls/42/merge");assert_eq!(method,Method::PUT);
        let (url,_,_)=review_request("gitea","https://git.example/api/v1","o","r",42,"comment","hello").unwrap();
        assert_eq!(url.path(),"/api/v1/repos/o/r/issues/42/comments");
        let (url,_,_)=review_request("bitbucket","https://api.bitbucket.org/2.0","o","r",42,"approve","").unwrap();
        assert_eq!(url.path(),"/2.0/repositories/o/r/pullrequests/42/approve");
        assert!(review_request("github","https://api.github.com","o","r",42,"request_changes","").is_err());
        assert!(review_request("github","https://api.github.com","o","r",0,"merge","").is_err());
    }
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
