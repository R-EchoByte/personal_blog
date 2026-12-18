import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

import { apiGet, resolveApiUrl } from "../services/api";
import "./MoviesPage.css";

type SourceKey = "all" | "bfzy" | "360" | "hongniu" | "haohua" | "iqiyi" | "qilin" | "lzi";
type SortMode = "updated_desc" | "hot";
type TimeRange = "all" | "24h" | "7d" | "30d";

type MovieFacet = {
  value: string;
  label: string;
};

type MovieSourceStatus = {
  source_site: Exclude<SourceKey, "all">;
  source_name: string;
  status: "ok" | "failed";
};

type MovieCatalogItem = {
  source_site: Exclude<SourceKey, "all">;
  source_name: string;
  movie_id: string;
  name: string;
  cover: string;
  type_id: string;
  type_name: string;
  updated_at: string;
  remark: string;
  detail_available: boolean;
  hits: number | null;
};

type MovieCatalogPage = {
  items: MovieCatalogItem[];
  page: number;
  page_size: number;
  source_site: SourceKey;
  source_quota: number;
  partial: boolean;
  upstream_has_more: boolean;
  has_more: boolean;
  source_statuses: MovieSourceStatus[];
  categories: MovieFacet[];
  content_kinds: MovieFacet[];
  years: number[];
  sort_applied: SortMode;
  hot_status: "" | "ready" | "fallback";
};

type PendingPage = {
  page: number;
  items: MovieCatalogItem[];
  sourceStatuses: MovieSourceStatus[];
};

type MoviePosterProps = {
  item: MovieCatalogItem;
};

type FilterSelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
};

const SOURCES: { key: SourceKey; label: string }[] = [
  { key: "all", label: "全部来源" },
  { key: "bfzy", label: "暴风" },
  { key: "360", label: "360" },
  { key: "hongniu", label: "红牛" },
  { key: "haohua", label: "豪华" },
  { key: "iqiyi", label: "爱奇艺资源" },
  { key: "qilin", label: "麒麟" },
];

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: "all", label: "全部时间" },
  { value: "24h", label: "近 24 小时" },
  { value: "7d", label: "近 7 天" },
  { value: "30d", label: "近 30 天" },
];

// 主分类导航，value 与后端 CONTENT_KIND_RULES 一一对应。
const NAV_KINDS: { value: string; label: string }[] = [
  { value: "", label: "全部" },
  { value: "movie", label: "电影" },
  { value: "series", label: "电视剧" },
  { value: "anime", label: "动漫" },
  { value: "variety", label: "综艺" },
];

function buildCatalogPath(
  page: number,
  sourceSite: SourceKey,
  category: string,
  contentKind: string,
  timeRange: TimeRange,
  year: number | null,
  sort: SortMode,
  query: string,
): string {
  const params = new URLSearchParams({
    page: String(page),
    source_site: sourceSite,
    time_range: timeRange,
    sort,
  });
  if (category) params.set("category", category);
  if (contentKind) params.set("content_kind", contentKind);
  if (year !== null) params.set("year", String(year));
  if (query) params.set("query", query);
  return `/api/v1/movies/catalog?${params}`;
}

function movieHref(movie: MovieCatalogItem): string {
  return `/movies/play?${new URLSearchParams({
    source_site: movie.source_site,
    movie_id: movie.movie_id,
  })}`;
}

function mergeCatalogItems(current: MovieCatalogItem[], incoming: MovieCatalogItem[]): MovieCatalogItem[] {
  const merged = new Map(current.map((item) => [`${item.source_site}:${item.movie_id}`, item]));
  for (const item of incoming) merged.set(`${item.source_site}:${item.movie_id}`, item);
  return [...merged.values()];
}

function FilterSelect({ label, value, onChange, options }: FilterSelectProps) {
  return (
    <label className="moviehub-select">
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function MoviePoster({ item }: MoviePosterProps) {
  const [failed, setFailed] = useState(!item.cover);

  useEffect(() => {
    setFailed(!item.cover);
  }, [item.cover]);

  if (failed) {
    return (
      <div className="moviehub-poster is-fallback" aria-label={`${item.name} 海报`}>
        <span>{item.name.slice(0, 1)}</span>
        <small>{item.type_name}</small>
      </div>
    );
  }

  return (
    <div className="moviehub-poster">
      <img
        src={resolveApiUrl(
          `/api/v1/movies/cover?u=${encodeURIComponent(item.cover)}`,
        )}
        alt={`${item.name} 海报`}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function MovieCardBody({ item }: MoviePosterProps) {
  return (
    <>
      <MoviePoster item={item} />
      <div className="moviehub-card-body">
        <div className="moviehub-card-topline">
          <span>{item.source_name}</span>
          <span>{item.type_name}</span>
        </div>
        <h3 title={item.name}>{item.name}</h3>
        <p>{item.remark || "暂无简介"}</p>
        <footer>
          <span>{item.updated_at || "更新时间未知"}</span>
          {item.detail_available ? (
            <span className="moviehub-card-action">立即播放</span>
          ) : (
            <span className="moviehub-unavailable">暂不支持播放</span>
          )}
        </footer>
      </div>
    </>
  );
}

function Hero({ item }: { item: MovieCatalogItem }) {
  const [coverFailed, setCoverFailed] = useState(!item.cover);

  useEffect(() => {
    setCoverFailed(!item.cover);
  }, [item.cover]);

  const coverUrl =
    item.cover && !coverFailed
      ? resolveApiUrl(`/api/v1/movies/cover?u=${encodeURIComponent(item.cover)}`)
      : "";

  return (
    <section className="moviehub-hero" aria-label="最新更新推荐">
      <div className="moviehub-hero-backdrop">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            loading="eager"
            onError={() => setCoverFailed(true)}
          />
        ) : null}
        <div className="moviehub-hero-scrim" />
      </div>
      <div className="moviehub-hero-inner">
        <div className="moviehub-hero-poster">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={`${item.name} 海报`}
              loading="eager"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <span className="moviehub-hero-poster-fallback">
              {item.name.slice(0, 1)}
            </span>
          )}
        </div>
        <div className="moviehub-hero-body">
          <p className="moviehub-hero-kicker">最新更新</p>
          <h1>{item.name}</h1>
          <p className="moviehub-hero-meta">
            {[item.type_name, item.source_name, item.updated_at]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="moviehub-hero-remark">{item.remark || "暂无简介"}</p>
          <div className="moviehub-hero-actions">
            {item.detail_available ? (
              <Link className="moviehub-hero-play" to={movieHref(item)}>
                <span aria-hidden="true">▶</span>
                立即播放
              </Link>
            ) : (
              <span className="moviehub-hero-unavailable">该来源暂不支持播放</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function LatestRail({ items }: { items: MovieCatalogItem[] }) {
  return (
    <section className="moviehub-latest" aria-label="最近更新">
      <header className="moviehub-section-head">
        <h2>最近更新</h2>
        <span>{items.length} 部</span>
      </header>
      <div className="moviehub-latest-track">
        {items.map((movie) => (
          <article
            key={`${movie.source_site}:${movie.movie_id}`}
            className="moviehub-latest-card"
          >
            {movie.detail_available ? (
              <Link
                className="moviehub-latest-link"
                to={movieHref(movie)}
                aria-label={`播放 ${movie.name}`}
              >
                <MoviePoster item={movie} />
                <h3 title={movie.name}>{movie.name}</h3>
              </Link>
            ) : (
              <div className="moviehub-latest-static">
                <MoviePoster item={movie} />
                <h3 title={movie.name}>{movie.name}</h3>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export default function MoviesPage() {
  const [sourceSite, setSourceSite] = useState<SourceKey>("all");
  const [contentKind, setContentKind] = useState("");
  const [category, setCategory] = useState("");
  const [timeRange, setTimeRange] = useState<TimeRange>("all");
  const [year, setYear] = useState<number | null>(null);
  const [sort, setSort] = useState<SortMode>("updated_desc");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<MovieCatalogItem[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [partial, setPartial] = useState(false);
  const [contentKinds, setContentKinds] = useState<MovieFacet[]>([]);
  const [categories, setCategories] = useState<MovieFacet[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [hotStatus, setHotStatus] = useState<MovieCatalogPage["hot_status"]>("");
  const [isLoading, setIsLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [retryPage, setRetryPage] = useState<number | null>(null);
  const [pendingPage, setPendingPage] = useState<PendingPage | null>(null);
  const queryKey = useMemo(
    () =>
      JSON.stringify({
        sourceSite,
        contentKind,
        category,
        timeRange,
        year,
        sort,
        query,
        reloadToken,
      }),
    [sourceSite, contentKind, category, timeRange, year, sort, query, reloadToken],
  );
  const queryEpochRef = useRef(0);
  const queryKeyRef = useRef(queryKey);
  const initialControllerRef = useRef<AbortController | null>(null);
  const moreControllerRef = useRef<AbortController | null>(null);
  const moreRequestRef = useRef(0);

  const displayedItems = useMemo(
    () => (pendingPage ? mergeCatalogItems(items, pendingPage.items) : items),
    [items, pendingPage],
  );
  const hotAvailable = sourceSite === "bfzy" || sourceSite === "360";

  useEffect(() => {
    const epoch = queryEpochRef.current + 1;
    queryEpochRef.current = epoch;
    queryKeyRef.current = queryKey;
    initialControllerRef.current?.abort();
    moreControllerRef.current?.abort();
    moreRequestRef.current += 1;

    const controller = new AbortController();
    initialControllerRef.current = controller;
    setIsLoading(true);
    setIsLoadingMore(false);
    setItems([]);
    setPage(0);
    setHasMore(false);
    setPartial(false);
    setPendingPage(null);
    setRetryPage(null);
    setError("");

    apiGet<MovieCatalogPage>(
      buildCatalogPath(1, sourceSite, category, contentKind, timeRange, year, sort, query),
      { signal: controller.signal },
    )
      .then((data) => {
        if (
          controller.signal.aborted ||
          queryEpochRef.current !== epoch ||
          queryKeyRef.current !== queryKey
        ) {
          return;
        }
        setItems(data.items);
        setPage(data.partial ? 0 : data.page);
        setHasMore(data.has_more);
        setPartial(data.partial);
        setCategories(data.categories);
        setContentKinds(data.content_kinds);
        setYears(data.years);
        setHotStatus(data.hot_status);
        setRetryPage(data.partial ? data.page : null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || queryEpochRef.current !== epoch) return;
        setError(reason instanceof Error ? reason.message : "片库加载失败");
      })
      .finally(() => {
        if (
          !controller.signal.aborted &&
          queryEpochRef.current === epoch &&
          queryKeyRef.current === queryKey
        ) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [category, queryKey, query, sourceSite, sort, timeRange, year]);

  const requestPage = async (targetPage: number, isRetry: boolean) => {
    if (isLoadingMore) return;
    const epoch = queryEpochRef.current;
    const requestKey = moreRequestRef.current + 1;
    moreRequestRef.current = requestKey;
    const controller = new AbortController();
    moreControllerRef.current?.abort();
    moreControllerRef.current = controller;
    setIsLoadingMore(true);
    setError("");

    try {
      const data = await apiGet<MovieCatalogPage>(
        buildCatalogPath(targetPage, sourceSite, category, contentKind, timeRange, year, sort, query),
        { signal: controller.signal },
      );
      if (
        controller.signal.aborted ||
        queryEpochRef.current !== epoch ||
        queryKeyRef.current !== queryKey ||
        moreRequestRef.current !== requestKey
      ) {
        return;
      }

      setCategories(data.categories);
      setContentKinds(data.content_kinds);
      setYears(data.years);
      setHotStatus(data.hot_status);
      setPartial(data.partial);
      setHasMore(data.has_more);
      if (data.partial) {
        setPendingPage({
          page: data.page,
          items: data.items,
          sourceStatuses: data.source_statuses,
        });
        setRetryPage(data.page);
        return;
      }

      setItems((current) => (isRetry && targetPage === 1 ? data.items : mergeCatalogItems(current, data.items)));
      setPage(data.page);
      setPendingPage(null);
      setRetryPage(null);
    } catch (reason) {
      if (controller.signal.aborted || queryEpochRef.current !== epoch) return;
      setError(reason instanceof Error ? reason.message : "加载更多失败");
    } finally {
      if (
        !controller.signal.aborted &&
        queryEpochRef.current === epoch &&
        queryKeyRef.current === queryKey &&
        moreRequestRef.current === requestKey
      ) {
        setIsLoadingMore(false);
      }
    }
  };

  const selectSource = (nextSource: SourceKey) => {
    setSourceSite(nextSource);
    setContentKind("");
    setCategory("");
    setYear(null);
    setSort("updated_desc");
  };

  const browseKind = (kind: string) => {
    setContentKind(kind);
    setCategory("");
    setTimeRange("all");
    setYear(null);
    setSort("updated_desc");
    setSearchInput("");
    setQuery("");
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContentKind("");
    setCategory("");
    setTimeRange("all");
    setYear(null);
    setSort("updated_desc");
    setQuery(searchInput.trim());
  };

  const resetFilters = () => {
    setContentKind("");
    setCategory("");
    setTimeRange("all");
    setYear(null);
    setSort("updated_desc");
    setSearchInput("");
    setQuery("");
  };

  // 仅在“默认浏览”状态下展示头条与最近更新，任何筛选/搜索/分页条件都会收起为普通网格。
  const isDefaultBrowse =
    sourceSite === "all" &&
    contentKind === "" &&
    category === "" &&
    timeRange === "all" &&
    year === null &&
    sort === "updated_desc" &&
    query === "";
  const heroItem = isDefaultBrowse && items.length > 0 ? items[0] : null;
  const latestItems = isDefaultBrowse && items.length > 1 ? items.slice(1, 7) : [];
  const gridItems = isDefaultBrowse
    ? [...items.slice(7), ...(pendingPage ? pendingPage.items : [])]
    : displayedItems;

  const kindOptions = [
    { value: "", label: "全部种类" },
    ...contentKinds.map((kind) => ({ value: kind.value, label: kind.label })),
  ];
  const categoryOptions = [
    { value: "", label: "全部分类" },
    ...categories.map((facet) => ({ value: facet.value, label: facet.label })),
  ];
  const yearOptions = [
    { value: "", label: "全部年份" },
    ...years.map((option) => ({ value: String(option), label: `${option} 年` })),
  ];
  const sortOptions = [
    { value: "updated_desc", label: "最近更新" },
    ...(hotAvailable ? [{ value: "hot", label: "源站热度" }] : []),
  ];

  return (
    <section className="moviehub-page">
      <header className="moviehub-masthead">
        <div className="moviehub-masthead-inner">
          <Link className="moviehub-brand" to="/">
            <span className="moviehub-brand-mark" aria-hidden="true">▶</span>
            <span>影视网</span>
          </Link>
          <nav className="moviehub-nav" aria-label="影视分类">
            {NAV_KINDS.map((kind) => (
              <button
                key={kind.value}
                type="button"
                className={contentKind === kind.value ? "is-active" : undefined}
                aria-current={contentKind === kind.value ? "page" : undefined}
                onClick={() => browseKind(kind.value)}
              >
                {kind.label}
              </button>
            ))}
          </nav>
          <form className="moviehub-search-form" onSubmit={submitSearch}>
            <input
              type="search"
              value={searchInput}
              placeholder="搜索片名"
              aria-label="搜索片名"
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput || query ? (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  setSearchInput("");
                  setQuery("");
                }}
              >
                清除
              </button>
            ) : null}
            <button type="submit">搜索</button>
          </form>
          <Link className="moviehub-home-link" to="/">
            返回首页
          </Link>
        </div>
      </header>

      {heroItem ? <Hero item={heroItem} /> : null}

      {latestItems.length > 0 ? <LatestRail items={latestItems} /> : null}

      <section className="moviehub-filterbar" aria-label="片库筛选">
        <div className="moviehub-filterbar-inner">
          <FilterSelect
            label="来源"
            value={sourceSite}
            onChange={(value) => selectSource(value as SourceKey)}
            options={SOURCES.map((source) => ({ value: source.key, label: source.label }))}
          />
          {contentKinds.length > 0 ? (
            <FilterSelect
              label="种类"
              value={contentKind}
              onChange={(value) => {
                setContentKind(value);
                setCategory("");
              }}
              options={kindOptions}
            />
          ) : null}
          <FilterSelect
            label="分类"
            value={category}
            onChange={setCategory}
            options={categoryOptions}
          />
          <FilterSelect
            label="时间"
            value={timeRange}
            onChange={(value) => setTimeRange(value as TimeRange)}
            options={TIME_RANGES.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
          />
          {years.length > 0 ? (
            <FilterSelect
              label="年份"
              value={year === null ? "" : String(year)}
              onChange={(value) => setYear(value === "" ? null : Number(value))}
              options={yearOptions}
            />
          ) : null}
          <FilterSelect
            label="排序"
            value={sort}
            onChange={(value) => setSort(value as SortMode)}
            options={sortOptions}
          />
          <button type="button" className="moviehub-reset" onClick={resetFilters}>
            重置筛选
          </button>
        </div>
      </section>

      <main className="moviehub-content">
        <header className="moviehub-content-head">
          <div>
            <p className="moviehub-content-kicker">
              {query ? `搜索「${query}」` : "影视片库"}
            </p>
            <h2>{isLoading ? "正在加载片库" : `共 ${displayedItems.length} 部`}</h2>
          </div>
          {hotStatus === "fallback" ? (
            <p className="moviehub-status-note" role="status">
              热门数据暂缺，已按最近更新排序
            </p>
          ) : null}
        </header>


        {isLoading ? (
          <section className="moviehub-grid moviehub-skeleton-grid" aria-label="正在加载片库">
            {Array.from({ length: 12 }, (_, index) => (
              <span key={index} className="moviehub-skeleton" />
            ))}
          </section>
        ) : null}

        {error ? (
          <section className="moviehub-feedback is-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => setReloadToken((value) => value + 1)}>
              重新加载
            </button>
          </section>
        ) : null}

        {!isLoading && !error && gridItems.length > 0 ? (
          <section className="moviehub-grid" aria-label="影视目录">
            {gridItems.map((movie) => (
              <article key={`${movie.source_site}:${movie.movie_id}`} className="moviehub-card">
                {movie.detail_available ? (
                  <Link
                    className="moviehub-card-link"
                    to={movieHref(movie)}
                    aria-label={`打开 ${movie.name} 的选集播放`}
                  >
                    <MovieCardBody item={movie} />
                  </Link>
                ) : (
                  <div className="moviehub-card-static">
                    <MovieCardBody item={movie} />
                  </div>
                )}
              </article>
            ))}
          </section>
        ) : null}

        {!isLoading && !error && displayedItems.length === 0 ? (
          <section className="moviehub-feedback">
            <p>当前筛选没有匹配内容，调整来源或筛选条件后重试。</p>
          </section>
        ) : null}

        {!isLoading && !error && ((!partial && hasMore) || retryPage !== null) ? (
          <div className="moviehub-load-more">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void requestPage(retryPage ?? page + 1, retryPage !== null)}
            >
              {isLoadingMore ? "正在加载…" : retryPage !== null ? "重新加载" : "加载更多"}
            </button>
          </div>
        ) : null}
      </main>
    </section>
  );
}
