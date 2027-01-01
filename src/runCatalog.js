import {scriptRunKey} from "./packageRunHistory.js";

export const runPackageCatalogKey = "branchdesk.registeredPackages.v1";

export function registeredPackages(paths, path) {
  return [path, ...paths.filter(item => item !== path)].slice(0, 12);
}

export function runCatalog(packages, recents, profiles) {
  const entries = profiles.map(profile => ({
    id: `profile:${profile.id}`, label: profile.name, detail: `${profile.cwd} · ${profile.manager}`, profile
  }));
  for (const info of packages) {
    for (const script of info.scripts) {
      const recent = recents.find(item => item.id === scriptRunKey(info.path, script));
      const preferred = recent?.manager || info.manager;
      const managers = info.available.includes(preferred) ? [preferred] : info.available;
      for (const manager of managers) {
        entries.push({
          id: JSON.stringify([info.path, script, manager]),
          label: recent?.label || script,
          detail: `${info.path} · ${manager}${recent?.favorite?" · Pinned":recent?" · Recent":""}`,
          packagePath: info.path, script, manager, config: recent
        });
      }
    }
  }
  return entries;
}

export function matchingRuns(catalog, query) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return catalog.filter(({label,detail,script,profile}) => {
    const searchable = [label,detail,script,profile?.executable].join(" ").toLowerCase();
    return words.every(word => searchable.includes(word));
  }).slice(0, 100);
}
