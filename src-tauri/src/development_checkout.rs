use std::path::Path;

fn same_checkout(repo:&Path,source:&Path)->bool {
    match (repo.canonicalize(),source.canonicalize()) {
        (Ok(repo),Ok(source))=>repo==source,
        _=>false,
    }
}
fn needs_no_watch(debug:bool,no_watch:bool,repo:&Path,source:&Path)->bool {
    debug&&!no_watch&&same_checkout(repo,source)
}
pub fn protect(repo:&Path)->Result<(),String> {
    let source=Path::new(env!("CARGO_MANIFEST_DIR")).parent();
    if source.is_some_and(|source|needs_no_watch(cfg!(debug_assertions),
        std::env::var_os("BRANCHDESK_SELF_CHECKOUT_NO_WATCH").is_some(),repo,source)) {
        return Err("This is the Branchdesk development source. Restart with `pnpm desktop:self` before checkout to prevent the development watcher from restarting the app mid-operation.".into());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protects_only_the_development_source_with_watching_enabled() {
        let source=Path::new(env!("CARGO_MANIFEST_DIR"));
        assert!(needs_no_watch(true,false,&source.join("."),source));
        assert!(!needs_no_watch(false,false,source,source));
        assert!(!needs_no_watch(true,true,source,source));
        assert!(!needs_no_watch(true,false,&source.join("missing"),source));
    }
}
