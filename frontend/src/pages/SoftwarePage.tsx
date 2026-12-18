import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppCard, AppIcon, StoreHeader } from "./software/SoftwareStoreParts";
import { useSoftwareStore } from "./software/SoftwareStoreData";
import { CATEGORY_TABS, PLATFORM_TABS } from "./software/softwareCatalog";
import "./SoftwareStore.css";

export default function SoftwarePage() {
  const { apps, loading, error, retry } = useSoftwareStore();
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("全部");
  const [platform, setPlatform] = useState("全部");
  const [sort, setSort] = useState("recommended");
  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    const result = apps.filter(app => (category === "全部" || app.category === category) &&
      (platform === "全部" || app.platforms.includes(platform)) &&
      (!query || `${app.name} ${app.summary} ${app.tags.join(" ")}`.toLowerCase().includes(query)));
    if (sort === "latest") result.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    else result.sort((a, b) => Number(b.featured) - Number(a.featured));
    return result;
  }, [apps, category, keyword, platform, sort]);
  const featured = apps.filter(app => app.featured).slice(0, 4);
  const latest = apps.filter(app => app.releases.length).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 4);
  const discovering = !keyword.trim() && category === "全部" && platform === "全部";
  const hero = featured[0];
  function reset() { setKeyword(""); setCategory("全部"); setPlatform("全部"); setSort("recommended"); }
  return <div className="software-store"><StoreHeader /><main className="store-main">
    <section className="store-hero"><div className="store-hero-copy">
      <p className="store-eyebrow">GOOD TOOLS. BETTER WORK.</p>
      <h1>好软件，<br /><span>让灵感即刻开工。</span></h1>
      <p>精选实用工具与脚本，找到适合你的下一款软件。</p>
      <form className="store-hero-search" role="search" onSubmit={event => {
        event.preventDefault(); document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
      }}><label className="store-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="搜索软件" placeholder="搜索软件、用途或标签" value={keyword} onChange={event => setKeyword(event.target.value)} /></label></form>
      <a className="store-primary" href="#catalog">探索软件 <span aria-hidden="true">↗</span></a>
      <div className="store-hero-platforms">Windows <span>·</span> macOS <span>·</span> Linux <span>·</span> Web</div>
    </div>
      {hero ? <Link className="store-hero-feature" to={`/software/${encodeURIComponent(hero.id)}`}><div className="store-feature-label">EDITOR’S PICK <span>本期精选</span></div><div className="store-hero-art"><AppIcon app={hero} large /><span>{hero.category}</span></div><div><h2>{hero.name}</h2><p>{hero.summary}</p></div><span className="store-feature-link">了解这款软件 ↗</span></Link> : null}
    </section>
    {discovering && featured.length ? <section className="store-section"><div className="store-section-head"><div><p className="store-eyebrow">CURATED COLLECTION</p><h2>值得装进你的电脑</h2></div><span className="store-muted">精挑细选，各有所长</span></div><div className="store-featured-grid">{featured.map(app => <AppCard app={app} featured key={app.id} />)}</div></section> : null}
    {discovering && latest.length ? <section className="store-section"><div className="store-section-head"><div><p className="store-eyebrow">JUST UPDATED</p><h2>最新上架与更新</h2></div><button className="store-text-button" onClick={() => { setSort("latest"); document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" }); }}>查看全部 ↗</button></div><div className="store-featured-grid">{latest.map(app => <AppCard app={app} key={app.id} />)}</div></section> : null}
    <section className="store-section store-catalog" id="catalog"><div className="store-section-head"><div><p className="store-eyebrow">YOUR NEXT FAVORITE</p><h2>发现全部软件</h2></div>{!discovering ? <button className="store-text-button" onClick={reset}>清除筛选</button> : null}</div>
      <div className="store-catalog-layout"><aside className="store-sidebar"><h3>浏览分类</h3><nav aria-label="软件分类">{CATEGORY_TABS.map(value => <button key={value} aria-pressed={category === value} className={category === value ? "is-active" : ""} onClick={() => setCategory(value)}><span className="store-category-name">{value === "全部" ? "全部软件" : value}</span><span className="store-category-count">{apps.filter(app => value === "全部" || app.category === value).length}</span></button>)}</nav></aside><div className="store-results"><div className="store-results-toolbar"><div className="store-filter-chips" aria-label="平台筛选">{PLATFORM_TABS.map(value => <button key={value} className={platform === value ? "is-active" : ""} aria-pressed={platform === value} onClick={() => setPlatform(value)}>{value}</button>)}</div><label className="store-sort">排序<select value={sort} onChange={event => setSort(event.target.value)}><option value="recommended">精选优先</option><option value="latest">最近更新</option></select></label></div>
      <p className="store-results-count">{loading ? "正在同步本站软件…" : `${filtered.length} 款软件`}{keyword ? ` · 搜索「${keyword}」` : ""}</p>
      {error ? <div className="store-notice" role="status">{error}<button onClick={retry}>重新加载</button></div> : null}
      <div className="store-app-grid">{filtered.map(app => <AppCard app={app} key={app.id} showCategory={category === "全部"} />)}</div>{!filtered.length ? <div className="store-empty"><h3>没有找到匹配的软件</h3><p>换个关键词，或试试其他分类和平台。</p><button onClick={reset}>清除筛选</button></div> : null}
      </div></div>
    </section>
  </main><footer className="store-footer">RESOHUB SOFTWARE · 精选工具，专注实用</footer></div>;
}
