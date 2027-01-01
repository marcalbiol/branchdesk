# Hosting connections

Open Pull requests and expand Hosting connections. Add an account with its API base URL and access token, then select the account and enter the repository owner and name. The selection is stored per worktree. Tokens are stored in the operating system credential store and are never included in workspace metadata.

The default API bases are `https://api.github.com` and `https://api.bitbucket.org/2.0`. For GitHub Enterprise use the instance's `/api/v3` URL. For Gitea use the instance's `/api/v1` URL. Verify the hostname before saving a token. Requests require HTTPS and redirects are not followed.

Connected accounts can read pull requests, reviews, Actions or pipelines, and issues. The resource selector loads provider responses on request. Provider permissions and rate limits may restrict access. Account deletion removes the credential from the system store. Review and merge writes are outside this read-only connection layer.
