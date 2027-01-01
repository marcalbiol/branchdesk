export function detectPullRequestRepository(remotes=[]) {
  for(const remote of remotes) {
    const url=String(remote.url||"").trim();
    const match=url.match(/(?:github\.com[:/]|bitbucket\.org[:/])([^/\s:]+)\/([^/\s]+?)(?:\.git)?$/i);
    if(!match)continue;
    const host=/bitbucket\.org/i.test(url)?"bitbucket":"github";
    return {host,workspace:match[1],repository:match[2],remote:remote.name||"origin"};
  }
  return null;
}

export function pullRequestEndpoint(repository,state) {
  const status=state==="open"?"OPEN":state==="merged"?"MERGED":"DECLINED";
  return repository.host==="bitbucket"
    ?`https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(repository.workspace)}/${encodeURIComponent(repository.repository)}/pullrequests?state=${status}&pagelen=50`
    :`https://api.github.com/repos/${encodeURIComponent(repository.workspace)}/${encodeURIComponent(repository.repository)}/pulls?state=${state}&per_page=50`;
}

export function normalizePullRequests(repository,payload) {
  const items=repository.host==="bitbucket"?(payload.values||[]):Array.isArray(payload)?payload:[];
  return items.map(item=>repository.host==="bitbucket"?{
    id:String(item.id),title:item.title||"Untitled pull request",author:item.author?.display_name||"Unknown author",
    source:item.source?.branch?.name||"",target:item.destination?.branch?.name||"",
    reviewers:(item.participants||[]).filter(p=>p.role==="REVIEWER").map(p=>p.user?.display_name||p.user?.nickname||"").filter(Boolean),
    url:item.links?.html?.href||"",created:item.created_on||"",updated:item.updated_on||"",state:item.state==="DECLINED"?"CLOSED":String(item.state||"OPEN").toUpperCase()
  }:{
    id:String(item.number),title:item.title||"Untitled pull request",author:item.user?.login||"Unknown author",
    source:item.head?.ref||"",target:item.base?.ref||"",url:item.html_url||"",
    reviewers:(item.requested_reviewers||[]).map(user=>user.login||user.username||"").filter(Boolean),
    created:item.created_at||"",updated:item.updated_at||"",state:item.state==="closed"&&item.merged_at?"MERGED":String(item.state||"open").toUpperCase()
  });
}
