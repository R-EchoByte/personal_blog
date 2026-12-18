import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppIcon, StoreHeader } from "./software/SoftwareStoreParts";
import { appDate, currentPlatform, downloadUrl, fileSize, useSoftwareStore } from "./software/SoftwareStoreData";
import "./SoftwareStore.css";

export default function SoftwareDetailPage() {
  const { softwareId } = useParams();
  const { apps, loading, error, retry } = useSoftwareStore();
  const app = apps.find(item => item.id === softwareId);
  const [platform, setPlatform] = useState(currentPlatform);
  const [copyMessage, setCopyMessage] = useState("");
  const availablePlatforms = app?.platforms.join(",") || "";
  useEffect(() => {
    const detected = currentPlatform();
    setPlatform(availablePlatforms.split(",").includes(detected) ? detected : "全部");
    setCopyMessage("");
  }, [softwareId, availablePlatforms]);
  useEffect(() => {
    if (copyMessage) { const timeout = window.setTimeout(() => setCopyMessage(""), 2500); return () => clearTimeout(timeout); }
  }, [copyMessage]);
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopyMessage("已复制"); }
    catch { setCopyMessage("复制失败，请选中文本手动复制"); }
  }
  if (!app) return <div className="software-store"><StoreHeader /><main className="store-main"><div className="store-empty"><h1>{loading ? "正在查找软件…" : "暂未找到该软件"}</h1><p>{error || "可以返回商店查看其他软件。"}</p>{error ? <button onClick={retry}>重新加载</button> : null}<Link to="/software">返回软件商店</Link></div></main></div>;
  const packages = app.releases.filter(item => platform === "全部" || item.platforms.includes(platform));
  const versions = [...new Set(app.releases.map(item => item.version || "未标注版本"))];
  const primaryHref = app.serviceUrl || (app.releases.length ? "#downloads" : app.officialDownload);
  let primaryLabel = "前往官方渠道 ↗";
  let sourceLabel = "精选软件";
  let sourceDescription = "软件官方渠道";
  if (app.releases.length) {
    primaryLabel = "选择下载版本 ↓";
    sourceLabel = "本站软件";
    sourceDescription = "本站托管文件";
  }
  if (app.serviceUrl) {
    primaryLabel = "进入服务平台 ↗";
    sourceLabel = "本站服务";
    sourceDescription = "本站部署服务";
  }
  return <div className="software-store"><StoreHeader /><main className="store-main store-detail">
    <Link className="store-back" to="/software">← 全部软件</Link>
    <section className="store-product-head"><AppIcon key={app.id} app={app} large /><div><div className="store-eyebrow">{app.category} / {sourceLabel}</div><h1>{app.name}</h1><p>{app.summary}</p><div className="store-tags">{app.tags.map(tag => <span key={tag}>{tag}</span>)}</div></div><a className="store-primary" href={primaryHref} target={app.serviceUrl || app.releases.length ? undefined : "_blank"} rel="noreferrer">{primaryLabel}</a></section>
    {error ? <p className="store-notice" role="status">{error}<button onClick={retry}>重新加载</button></p> : null}
    <div className="store-detail-layout"><div className="store-detail-body">
      <section className="store-section"><h2>软件介绍</h2><p className="store-description">{app.description}</p></section>
      {app.screenshots.length ? <section className="store-section"><h2>软件截图</h2><div className="store-screenshots">{app.screenshots.map((url, index) => <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`${app.name} 软件截图 ${index + 1}`} loading="lazy" /></a>)}</div></section> : null}
      {!app.serviceUrl ? <section className="store-section" id="downloads"><div className="store-section-head"><div><p className="store-eyebrow">GET THE APP</p><h2>下载与安装</h2></div><span className="store-muted">{app.releases.length ? "本站文件" : "官方下载"}</span></div>
        <p className="store-muted">{app.releases.length ? "选择对应系统与架构的文件。SHA-256 可用于验证文件是否完整。" : "安装包、最新版本和授权说明以软件官方页面为准。"}</p>
        <div className="store-filter-chips" aria-label="下载平台">{["全部", ...app.platforms].map(value => <button key={value} className={platform === value ? "is-active" : ""} aria-pressed={platform === value} onClick={() => setPlatform(value)}>{value}{value === currentPlatform() && value !== "全部" ? " · 当前系统" : ""}</button>)}</div>
        {!app.releases.length ? <div className="store-download-card"><div><strong>{app.name}</strong><p>通过官方渠道获取软件与安装说明</p><span className="store-muted">支持 {app.platforms.join(" / ")}</span></div><a className="store-primary" href={app.officialDownload} target="_blank" rel="noreferrer">前往官方渠道 ↗</a></div> : null}
        {app.releases.length && !packages.length ? <div className="store-empty"><p>暂未提供该系统的安装包，可以选择其他平台查看。</p><button onClick={() => setPlatform("全部")}>查看全部版本</button></div> : null}
        {packages.map(item => <article className="store-download-card" key={item.id}><div className="store-download-info"><strong>{item.version ? `版本 ${item.version}` : "未标注版本"}</strong><p>{item.platforms.join(" / ")} · {item.architecture || "架构未标注"} · {fileSize(item.file_size)}</p><span className="store-file-name">{item.file_name}</span><small>{appDate(item.created_at)} 发布</small>{item.note ? <p className="store-description">{item.note}</p> : null}
          {item.sha256 ? <details className="store-checksum"><summary>文件校验 SHA-256</summary><code>{item.sha256}</code><button onClick={() => void copy(item.sha256)}>复制校验值</button></details> : null}
          {item.kind === "script" && item.wget_command ? <div className="store-command"><label>下载脚本命令<input aria-label="脚本下载命令" value={item.wget_command} readOnly onFocus={event => event.target.select()} /></label><button onClick={() => void copy(item.wget_command!)}>复制命令</button><small>先查看脚本内容与运行要求，再按需执行。</small></div> : null}
        </div><a className="store-primary" href={downloadUrl(item)}>下载文件 ↓</a></article>)}
        {copyMessage ? <p role="status">{copyMessage}</p> : null}
      </section> : null}
      {app.releases.length ? <section className="store-section"><h2>版本记录</h2>{versions.map(version => { const releases = app.releases.filter(item => (item.version || "未标注版本") === version); const logs = [...new Set(releases.map(item => item.changelog).filter(Boolean))]; return <article className="store-version" key={version}><div><strong>{version}</strong><span>{appDate(releases[0].created_at)}</span></div>{logs.length ? logs.map(log => <p className="store-description" key={log}>{log}</p>) : <p className="store-muted">该版本暂无更新说明。</p>}</article>; })}</section> : null}
    </div><aside className="store-product-meta"><h2>软件信息</h2><dl><dt>支持平台</dt><dd>{app.platforms.join(" / ")}</dd><dt>开发者 / 发布者</dt><dd>{app.developer || "以官方信息为准"}</dd><dt>授权方式</dt><dd>{app.license || "请查看软件授权说明"}</dd><dt>{app.serviceUrl ? "服务位置" : "下载来源"}</dt><dd>{sourceDescription}</dd>{app.updatedAt ? <><dt>资料更新</dt><dd>{appDate(app.updatedAt)}</dd></> : null}</dl>{app.website ? <a href={app.website} target="_blank" rel="noreferrer">访问软件官网 ↗</a> : null}{!app.serviceUrl ? <p className="store-muted">安装前请确认系统要求、软件授权及所选文件的架构。</p> : null}</aside></div>
  </main><footer className="store-footer">RESOHUB SOFTWARE · 发现好工具，让工作更顺手</footer></div>;
}
