import React from "react";
import {FolderOpen, GitFork, FolderGit2, X, ArrowUpRight, Clock3} from "lucide-react";
import "./workspace-home.css";

export default function WorkspaceHome({workspace, opening, onOpen, onClone, onProject, onRemove}) {
  const projects=[...new Map(workspace.groups.flatMap(g=>g.projects.map(p=>[p.path,{...p,group:g.id}]))).values()];
  return <main className="workspace-home">
    <div className="home-content">
      <div className="home-intro">
        <div className="home-mark"><GitFork size={28}/></div>
        <div className="home-kicker">BRANCHDESK</div>
        <h1>Welcome to Branchdesk</h1>
        <p>Open a repository or clone one to start reviewing your Git work.</p>
      </div>
      <section aria-label="Repository actions" className="home-actions">
        <button className="home-action" onClick={onOpen} disabled={!!opening}>
          <span className="home-action-icon"><FolderOpen size={22}/></span>
          <span><strong>Open repository</strong><small>Choose a Git repository on this computer.</small></span>
          <ArrowUpRight size={17} className="home-arrow"/>
        </button>
        <button className="home-action" onClick={onClone} disabled={!!opening}>
          <span className="home-action-icon"><GitFork size={22}/></span>
          <span><strong>Clone repository</strong><small>Copy a repository from a remote URL.</small></span>
          <ArrowUpRight size={17} className="home-arrow"/>
        </button>
      </section>
      <section className="home-recent" aria-label="Recent projects">
        <div className="home-section-heading"><Clock3 size={17}/><h2>Recent projects</h2><span>{projects.length}</span></div>
        {projects.length ? <div className="home-projects">{projects.map(p=><div className="home-project" key={p.path}>
          <button className="home-project-open" disabled={!!opening} onClick={()=>onProject(p,p.group)}>
            <FolderGit2 size={19}/><span><strong>{p.name}</strong><small title={p.path}>{p.path}</small></span>
          </button>
          <button className="icon-btn" title={"Remove project "+p.name} aria-label={"Remove project "+p.name}
            disabled={!!opening} onClick={()=>onRemove(p)}><X size={15}/></button>
        </div>)}</div> : <div className="home-empty">Your recently opened projects will appear here.</div>}
      </section>
      {opening&&<p role="status" className="home-opening">Opening {opening.name}…</p>}
    </div>
  </main>;
}
