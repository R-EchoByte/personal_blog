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

type SourceKey = "all" | "bfzy" | "360" | "lzi";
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

type FilterButtonProps = {
  active: boolean;
  label: string;
  onClick: () => void;
};

type MoviePosterProps = {
  item: MovieCatalogItem;
};

const SOURCES: { key: SourceKey; label: string }[] = [
  { key: "all", label: "全部可播放来源" },
  { key: "bfzy", label: "暴风" },
  { key: "360", label: "360" },
];

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "24h", label: "近 24 小时" },
  { value: "7d", label: "近 7 天" },
  { value: "30d", label: "近 30 天" },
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

function FilterButton({ active, label, onClick }: FilterButtonProps) {
  return (
    <button
      type="button"
      className={active ? "moviehub-filter is-active" : "moviehub-filter"}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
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
        <p>{item.remark || "更新信息待同步"}</p>
        <footer>
          <span>{item.updated_at || "更新时间未知"}</span>
          {item.detail_available ? (
            <span className="moviehub-card-action">点击选集</span>
          ) : (
            <span className="moviehub-unavailable">该来源暂不支持播放</span>
          )}
        </footer>
      </div>
    </>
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
  const [sourceStatuses, setSourceStatuses] = useState<MovieSourceStatus[]>([]);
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
    () => (pendingPage ? [...items, ...pendingPage.items] : items),
    [items, pendingPage],
  );
  const hotAvailable = sourceSite === "bfzy" || sourceSite === "360";
  const failedSources = sourceStatuses.filter((status) => status.status === "failed");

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
    setSourceStatuses([]);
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
        setSourceStatuses(data.source_statuses);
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

      setSourceStatuses(data.source_statuses);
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

      setItems((current) => (isRetry && targetPage === 1 ? data.items : [...current, ...data.items]));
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

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContentKind("");
    setCategory("");
    setTimeRange("all");
    setYear(null);
    setSort("updated_desc");
    setQuery(searchInput.trim());
  };

  const clearFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContentKind("");
    setCategory("");
    setTimeRange("all");
    setYear(null);
    setSort("updated_desc");
    setSearchInput("");
    setQuery("");
  };

  return (
    <section className="moviehub-page">
      <header className="moviehub-masthead">
        <div className="moviehub-masthead-inner">
          <Link className="moviehub-brand" to="/">
            <span className="moviehub-brand-mark">▶</span>
            <span>影视网</span>
          </Link>
          <nav className="moviehub-nav" aria-label="影视导航">
            <span className="is-active">片库</span>
            <span>精确选集</span>
            <span>服务端中转</span>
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

      <section className="moviehub-filter-stage" aria-label="片库筛选">
        <div className="moviehub-filter-inner">
          <div className="moviehub-filter-heading">
            <p>视频目录</p>
            <h1>发现此刻想看的内容</h1>
          </div>
          <form className="moviehub-filter-groups" onSubmit={clearFilters}>
            <div className="moviehub-filter-row">
              <span className="moviehub-filter-label">来源</span>
              <div className="moviehub-filter-options">
                {SOURCES.map((source) => (
                  <FilterButton
                    key={source.key}
                    active={sourceSite === source.key}
                    label={source.label}
                    onClick={() => selectSource(source.key)}
                  />
                ))}
              </div>
            </div>
            {contentKinds.length > 0 ? (
              <div className="moviehub-filter-row">
                <span className="moviehub-filter-label">种类</span>
                <div className="moviehub-filter-options">
                  <FilterButton
                    active={!contentKind}
                    label="全部"
                    onClick={() => setContentKind("")}
                  />
                  {contentKinds.map((kind) => (
                    <FilterButton
                      key={kind.value}
                      active={contentKind === kind.value}
                      label={kind.label}
                      onClick={() => {
                        setContentKind(kind.value);
                        setCategory("");
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            <div className="moviehub-filter-row">
              <span className="moviehub-filter-label">分类</span>
              <div className="moviehub-filter-options">
                <FilterButton
                  active={!category}
                  label="全部"
                  onClick={() => setCategory("")}
                />
                {categories.map((facet) => (
                  <FilterButton
                    key={facet.value}
                    active={category === facet.value}
                    label={facet.label}
                    onClick={() => setCategory(facet.value)}
                  />
                ))}
              </div>
            </div>
            <div className="moviehub-filter-row">
              <span className="moviehub-filter-label">更新时间</span>
              <div className="moviehub-filter-options">
                {TIME_RANGES.map((option) => (
                  <FilterButton
                    key={option.value}
                    active={timeRange === option.value}
                    label={option.label}
                    onClick={() => setTimeRange(option.value)}
                  />
                ))}
              </div>
            </div>
            {years.length > 0 ? (
              <div className="moviehub-filter-row">
                <span className="moviehub-filter-label">更新年份</span>
                <div className="moviehub-filter-options">
                  <FilterButton
                    active={year === null}
                    label="全部"
                    onClick={() => setYear(null)}
                  />
                  {years.map((option) => (
                    <FilterButton
                      key={option}
                      active={year === option}
                      label={String(option)}
                      onClick={() => setYear(option)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            <div className="moviehub-filter-row">
              <span className="moviehub-filter-label">排序</span>
              <div className="moviehub-filter-options">
                <FilterButton
                  active={sort === "updated_desc"}
                  label="最近更新"
                  onClick={() => setSort("updated_desc")}
                />
                {hotAvailable ? (
                  <FilterButton
                    active={sort === "hot"}
                    label="源站热度"
                    onClick={() => setSort("hot")}
                  />
                ) : null}
              </div>
              <button className="moviehub-reset" type="submit">
                重置筛选
              </button>
            </div>
          </form>
        </div>
      </section>

      <main className="moviehub-content">
        <header className="moviehub-content-head">
          <div>
            <p className="moviehub-content-kicker">{sourceSite === "all" ? "多源同步目录" : "单源目录"}</p>
            <h2>{isLoading ? "正在同步片源" : `本页显示 ${displayedItems.length} 部`}</h2>
          </div>
          {hotStatus === "fallback" ? (
            <p className="moviehub-status-note" role="status">
              热度数据不完整，已按更新时间排序
            </p>
          ) : null}
        </header>

        {partial ? (
          <section className="moviehub-partial" role="status" aria-live="polite">
            <p>
              本页片源不完整：{failedSources.map((source) => source.source_name).join("、") || "部分来源"}
              暂时不可用。
            </p>
            {retryPage !== null ? (
              <button type="button" onClick={() => void requestPage(retryPage, true)}>
                重试本页
              </button>
            ) : null}
          </section>
        ) : null}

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

        {!isLoading && !error && displayedItems.length > 0 ? (
          <section className="moviehub-grid" aria-label="影视目录">
            {displayedItems.map((movie) => (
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

        {!isLoading && !error && !partial && hasMore ? (
          <div className="moviehub-load-more">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void requestPage(page + 1, false)}
            >
              {isLoadingMore ? "正在同步下一页…" : "加载更多"}
            </button>
          </div>
        ) : null}
      </main>
    </section>
  );
}
