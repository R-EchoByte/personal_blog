import { useState } from "react";
import { Link } from "react-router-dom";
import type { StoreApp } from "./SoftwareStoreData";

export function AppIcon({ app, large = false }: { app: StoreApp; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <span className={`store-icon${app.icon && !failed ? " has-brand" : ""}${large ? " is-large" : ""}`} aria-hidden="true">
    {app.icon && !failed ? <img src={app.icon} alt="" loading="lazy" onError={() => setFailed(true)} /> :
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M9 4v16M4 10h16M13 14h3M13 17h3" /></svg>}
  </span>;
}

export function StoreHeader() {
  return <header className="store-header"><Link className="store-brand" to="/software"><span aria-hidden="true">▦</span><span>软件商店<small>RESOHUB / SOFTWARE</small></span></Link>
    <nav aria-label="软件商店导航"><Link to="/software">发现软件</Link><Link to="/software/admin">软件管理</Link><Link to="/">返回首页 <span aria-hidden="true">↗</span></Link></nav></header>;
}

export function AppCard({ app, featured = false, showCategory = true }: { app: StoreApp; featured?: boolean; showCategory?: boolean }) {
  return <Link className={`store-app-card${featured ? " is-featured" : ""}`} to={`/software/${encodeURIComponent(app.id)}`} title={app.name}>
    <div className="store-card-heading">
      <AppIcon app={app} />
      <div className="store-card-identity"><h3>{app.name}</h3>{showCategory ? <span>{app.category}</span> : null}</div>
    </div>
    <p className="store-card-summary">{app.summary}</p>
    <div className="store-card-foot"><div className="store-platform-list">{app.platforms.map(platform => <span key={platform}>{platform}</span>)}</div>{app.releases.length ? <span className="store-hosted-label">本站下载</span> : null}</div>
  </Link>;
}
