from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import quote, urljoin, urlparse

import httpx

from app.core.settings import settings
from app.schemas.movie import (
    MovieCatalogItem,
    MovieCatalogPage,
    MovieDetail,
    MovieEpisode,
    MovieFacet,
    MovieSearchResult,
    MovieSourceStatus,
    PlaySource,
)

SEARCH_PATH = "/api.php/provide/vod/"
SEARCH_TIMEOUT = 8.0
CATALOG_TIMEOUT = 4.0
DETAIL_TIMEOUT = 4.0
PROXY_TIMEOUT = 15.0
CATALOG_PAGE_SIZE = 24
AGGREGATE_SOURCE_QUOTA = 12
SINGLE_SOURCE_QUOTA = 24
HOT_CANDIDATE_LIMIT = 12
HOT_CONCURRENCY = 4
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

_BLOCKED_HOSTS = {
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "::1",
}
_BLOCKED_PREFIXES = ("10.", "192.168.", "169.254.")


@dataclass(frozen=True)
class MovieSource:
    key: str
    name: str
    url: str
    detail_available: bool
    hot_available: bool


MOVIE_SOURCES = (
    MovieSource("bfzy", "暴风", "https://bfzyapi.com", True, True),
    MovieSource("360", "360", "https://360zy.com", True, True),
    MovieSource("lzi", "量子", "https://cj.lziapi.com", False, False),
)
SOURCE_BY_KEY = {source.key: source for source in MOVIE_SOURCES}
PLAYABLE_MOVIE_SOURCES = tuple(
    source for source in MOVIE_SOURCES if source.detail_available
)


class MovieSourceError(RuntimeError):
    pass


class MovieNotFoundError(MovieSourceError):
    pass


@dataclass
class _CatalogSourcePage:
    source: MovieSource
    items: list[MovieCatalogItem]
    facet_items: list[MovieCatalogItem]
    categories: list[MovieFacet]
    has_more: bool


def get_movie_source(source_key: str) -> MovieSource:
    source = SOURCE_BY_KEY.get(source_key)
    if source is None:
        raise MovieSourceError("未知影视来源")
    return source


def _is_safe_remote(url: str) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return False
    host = (parsed.hostname or "").lower()
    if not host or host in _BLOCKED_HOSTS or host.endswith(".local"):
        return False
    if host.startswith(_BLOCKED_PREFIXES):
        return False
    if host.startswith("172.") and 16 <= int(host.split(".")[1] or 0) <= 31:
        return False
    return True


def _source_label(site: str, play_from: str) -> str:
    if "bfzy" in play_from or "bfzy" in site:
        return "暴风"
    if "lzi" in play_from:
        return "量子"
    if "360" in play_from or "360" in site:
        return "360"
    if "kuaizy" in play_from:
        return "快看"
    return play_from or "默认"


def _parse_episodes(play_url: str, route_index: int) -> list[MovieEpisode]:
    episodes: list[MovieEpisode] = []
    for episode_index, item in enumerate(play_url.split("#")):
        parts = item.split("$", 1)
        if len(parts) == 2 and parts[1].strip():
            label = parts[0].strip() or f"第{episode_index + 1}集"
            episodes.append(
                MovieEpisode(
                    id=f"{route_index}:{episode_index}",
                    label=label,
                    url=parts[1].strip(),
                )
            )
        elif parts[0].strip():
            episodes.append(
                MovieEpisode(
                    id=f"{route_index}:{episode_index}",
                    label=f"第{episode_index + 1}集",
                    url=parts[0].strip(),
                )
            )
    return episodes


def _parse_play_sources(item: dict, source_key: str) -> list[PlaySource]:
    play_from = str(item.get("vod_play_from", "") or "")
    play_url = str(item.get("vod_play_url", "") or "")
    source_names = [name for name in play_from.split("$$$") if name]
    url_groups = play_url.split("$$$")

    play_sources: list[PlaySource] = []
    for route_index, group in enumerate(url_groups):
        name = (
            source_names[route_index]
            if route_index < len(source_names)
            else "默认线路"
        )
        episodes = _parse_episodes(group, route_index)
        if episodes:
            play_sources.append(
                PlaySource(
                    id=str(route_index),
                    name=_source_label(source_key, name),
                    episodes=episodes,
                )
            )
    return play_sources


def _parse_vod_item(site: str, item: dict) -> MovieSearchResult:
    return MovieSearchResult(
        source_site=site,
        source_name=_source_label(site, ""),
        movie_id=str(item.get("vod_id", "")),
        name=str(item.get("vod_name", "") or "").strip(),
        cover=str(item.get("vod_pic", "") or ""),
        year=str(item.get("vod_year", "") or ""),
        category=str(item.get("vod_class", "") or ""),
        remark=str(item.get("vod_remarks", "") or ""),
        play_sources=_parse_play_sources(item, site),
    )


def _parse_datetime(value: str) -> datetime | None:
    normalized = value.strip().replace("Z", "+00:00")
    if not normalized:
        return None
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        for format_string in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
            try:
                parsed = datetime.strptime(normalized, format_string)
                break
            except ValueError:
                continue
        else:
            return None
    return parsed.replace(tzinfo=None)


def _parse_catalog_item(source: MovieSource, item: dict) -> MovieCatalogItem | None:
    movie_id = str(item.get("vod_id", "") or "").strip()
    if not movie_id:
        return None
    name = str(item.get("vod_name", "") or "").strip() or "未命名影片"
    type_name = str(item.get("type_name", "") or "").strip() or "其他"
    return MovieCatalogItem(
        source_site=source.key,
        source_name=source.name,
        movie_id=movie_id,
        name=name,
        cover=str(item.get("vod_pic", "") or ""),
        type_id=str(item.get("type_id", "") or ""),
        type_name=type_name,
        updated_at=str(item.get("vod_time", "") or ""),
        remark=str(item.get("vod_remarks", "") or ""),
        detail_available=source.detail_available,
    )


def _matches_time_range(item: MovieCatalogItem, time_range: str) -> bool:
    if time_range == "all":
        return True
    timestamp = _parse_datetime(item.updated_at)
    if timestamp is None:
        return False
    now = datetime.now()
    windows: dict[str, timedelta] = {
        "24h": timedelta(days=1),
        "7d": timedelta(days=7),
        "30d": timedelta(days=30),
    }
    window = windows.get(time_range)
    if window is None:
        return False
    return timestamp >= now - window


def _matches_year(item: MovieCatalogItem, year: int | None) -> bool:
    if year is None:
        return True
    timestamp = _parse_datetime(item.updated_at)
    return timestamp is not None and timestamp.year == year


def _sort_updated(items: list[MovieCatalogItem]) -> list[MovieCatalogItem]:
    return sorted(
        items,
        key=lambda item: (
            _parse_datetime(item.updated_at) or datetime.min,
            item.movie_id,
        ),
        reverse=True,
    )


def _build_categories(
    pages: list[_CatalogSourcePage], source_key: str
) -> list[MovieFacet]:
    facets: dict[str, MovieFacet] = {}
    for page in pages:
        for facet in page.categories:
            facets.setdefault(facet.value, facet)
    return sorted(facets.values(), key=lambda facet: facet.label)[:24]


def _build_years(items: list[MovieCatalogItem]) -> list[int]:
    return sorted(
        {
            timestamp.year
            for item in items
            if (timestamp := _parse_datetime(item.updated_at)) is not None
        },
        reverse=True,
    )


def _parse_catalog_categories(
    payload: dict,
    source_key: str,
    fallback_items: list[MovieCatalogItem],
) -> list[MovieFacet]:
    facets: dict[str, MovieFacet] = {}
    for entry in payload.get("class") or []:
        type_name = str(entry.get("type_name", "") or "").strip()
        type_id = str(entry.get("type_id", "") or "").strip()
        value = type_name if source_key == "all" else type_id
        if value and type_name:
            facets.setdefault(value, MovieFacet(value=value, label=type_name))
    if facets:
        return sorted(facets.values(), key=lambda facet: facet.label)[:24]
    for item in fallback_items:
        value = item.type_name if source_key == "all" else item.type_id
        if value:
            facets.setdefault(value, MovieFacet(value=value, label=item.type_name))
    return sorted(facets.values(), key=lambda facet: facet.label)[:24]

def _is_anime_category(name: str) -> bool:
    return any(token in name for token in ("动漫", "动画", "漫剧", "国创"))

CONTENT_KIND_RULES: dict[str, tuple[str, ...]] = {
    "movie": ("电影",),
    "series": ("连续剧", "电视剧"),
    "documentary": ("纪录片",),
    "anime": ("动漫", "动画", "漫剧", "国创"),
    "variety": ("综艺",),
    "short": ("短剧", "爽文"),
    "ai_short": ("AI漫剧",),
}

CONTENT_KIND_LABELS = {
    "movie": "电影",
    "series": "电视剧",
    "documentary": "纪录片",
    "anime": "动漫",
    "variety": "综艺",
    "short": "短剧",
    "ai_short": "AI短剧",
}


def _source_content_kind_type_id(classes: list[dict], kind: str) -> str | None:
    if not kind:
        return ""
    keywords = CONTENT_KIND_RULES.get(kind)
    if keywords is None:
        return None
    matches = [
        entry
        for entry in classes
        if any(
            keyword in str(entry.get("type_name", "") or "")
            for keyword in keywords
        )
    ]
    if not matches:
        return None
    root_matches = [
        entry for entry in matches if str(entry.get("type_pid", "0")) in {"", "0"}
    ]
    return str((root_matches or matches)[0].get("type_id", "") or "")



def _is_type_descendant(
    classes: list[dict],
    entry: dict,
    root_type_id: str,
) -> bool:
    by_id = {
        str(candidate.get("type_id", "") or ""): candidate
        for candidate in classes
    }
    current = entry
    visited: set[str] = set()
    while current:
        current_id = str(current.get("type_id", "") or "")
        if current_id == root_type_id:
            return True
        parent_id = str(current.get("type_pid", "") or "")
        if not parent_id or parent_id in visited:
            return False
        visited.add(parent_id)
        current = by_id.get(parent_id)
    return False
def _source_category_type_id(classes: list[dict], category: str) -> str:
    if category == "anime":
        root_matches = [
            entry
            for entry in classes
            if str(entry.get("type_pid", "0")) in {"", "0"}
            and _is_anime_category(str(entry.get("type_name", "") or ""))
        ]
        matches = root_matches or [
            entry
            for entry in classes
            if _is_anime_category(str(entry.get("type_name", "") or ""))
        ]
    else:
        matches = [
            entry
            for entry in classes
            if str(entry.get("type_name", "") or "").strip() == category
        ]
    if not matches:
        return ""
    return str(matches[0].get("type_id", "") or "")


def _build_categories_from_classes(
    class_batches: dict[str, list[dict]],
    source_key: str,
    pages: list[_CatalogSourcePage],
    content_kind: str = "",
) -> list[MovieFacet]:
    facets: dict[str, MovieFacet] = {}
    has_anime = False
    for classes in class_batches.values():
        root_type_id = _source_content_kind_type_id(classes, content_kind)
        for entry in classes:
            type_name = str(entry.get("type_name", "") or "").strip()
            type_id = str(entry.get("type_id", "") or "").strip()
            if root_type_id and not _is_type_descendant(classes, entry, root_type_id):
                continue
            if content_kind and type_id == root_type_id:
                continue
            if _is_anime_category(type_name):
                has_anime = True
                if content_kind != "anime":
                    continue
            value = type_name if source_key == "all" else type_id
            if value and type_name:
                facets.setdefault(value, MovieFacet(value=value, label=type_name))
    if not facets:
        for facet in _build_categories(pages, source_key):
            if _is_anime_category(facet.label):
                has_anime = True
                if content_kind != "anime":
                    continue
            facets.setdefault(facet.value, facet)
    result = sorted(facets.values(), key=lambda facet: facet.label)[:24]
    if has_anime and not content_kind:
        result = [MovieFacet(value="anime", label="动漫"), *result]
    return result[:24]


def _build_content_kinds(class_batches: dict[str, list[dict]]) -> list[MovieFacet]:
    kinds = []
    for value, label in CONTENT_KIND_LABELS.items():
        if any(
            _source_content_kind_type_id(classes, value)
            for classes in class_batches.values()
        ):
            kinds.append(MovieFacet(value=value, label=label))
    return kinds


async def _fetch_catalog_source(
    client: httpx.AsyncClient,
    source: MovieSource,
    page: int,
    quota: int,
    source_key: str,
    category: str,
    source_filter_type_id: str | None,
    time_range: str,
    year: int | None,
    query: str,
) -> _CatalogSourcePage:
    if source_filter_type_id is None:
        return _CatalogSourcePage(source, [], [], [], False)
    params = {"ac": "videolist", "pg": page, "limit": quota}
    if source_filter_type_id:
        params["t"] = source_filter_type_id
    if query:
        params["wd"] = query
    response = await client.get(f"{source.url}{SEARCH_PATH}", params=params)
    response.raise_for_status()
    payload = response.json()
    raw_items = [
        parsed
        for entry in payload.get("list") or []
        if (parsed := _parse_catalog_item(source, entry)) is not None
    ]
    time_filtered = [
        item
        for item in raw_items
        if _matches_time_range(item, time_range) and _matches_year(item, year)
    ]
    category_filtered = [
        item
        for item in time_filtered
        if not category
        or source_filter_type_id
        or (
            item.type_name == category
            if source_key == "all"
            else item.type_id == category
        )
    ]
    current_page = int(payload.get("page") or page)
    page_count = int(payload.get("pagecount") or current_page)
    return _CatalogSourcePage(
        source=source,
        items=_sort_updated(category_filtered),
        facet_items=time_filtered,
        categories=_parse_catalog_categories(payload, source_key, time_filtered),
        has_more=current_page < page_count,
    )


async def _fetch_source_categories(
    client: httpx.AsyncClient,
    source: MovieSource,
) -> list[dict]:
    response = await client.get(
        f"{source.url}{SEARCH_PATH}",
        params={"ac": "list"},
    )
    response.raise_for_status()
    classes = response.json().get("class") or []
    return classes if isinstance(classes, list) else []


def _round_robin_catalog_items(
    pages: list[_CatalogSourcePage], page_size: int
) -> list[MovieCatalogItem]:
    rows = [page.items for page in pages]
    positions = [0] * len(rows)
    seen: set[tuple[str, str]] = set()
    result: list[MovieCatalogItem] = []
    while len(result) < page_size:
        progressed = False
        for index, row in enumerate(rows):
            while positions[index] < len(row):
                item = row[positions[index]]
                positions[index] += 1
                progressed = True
                identity = (item.source_site, item.movie_id)
                if identity in seen:
                    continue
                seen.add(identity)
                result.append(item)
                break
            if len(result) == page_size:
                break
        if not progressed:
            break
    return result


async def _fetch_detail_item(
    source: MovieSource,
    movie_id: str,
    timeout: float = DETAIL_TIMEOUT,
) -> MovieDetail:
    async with httpx.AsyncClient(
        headers={"User-Agent": USER_AGENT},
        timeout=timeout,
    ) as client:
        response = await client.get(
            f"{source.url}{SEARCH_PATH}",
            params={"ac": "detail", "ids": movie_id},
        )
    response.raise_for_status()
    payload = response.json()
    exact_item = next(
        (
            item
            for item in payload.get("list") or []
            if str(item.get("vod_id", "")) == movie_id
        ),
        None,
    )
    if exact_item is None:
        raise MovieNotFoundError("未找到指定影视详情")
    return MovieDetail(
        source_site=source.key,
        source_name=source.name,
        movie_id=movie_id,
        name=str(exact_item.get("vod_name", "") or "").strip() or "未命名影片",
        cover=str(exact_item.get("vod_pic", "") or ""),
        type_id=str(exact_item.get("type_id", "") or ""),
        type_name=str(exact_item.get("type_name", "") or "").strip() or "其他",
        updated_at=str(exact_item.get("vod_time", "") or ""),
        remark=str(exact_item.get("vod_remarks", "") or ""),
        hits=_parse_optional_int(exact_item.get("vod_hits")),
        play_sources=_parse_play_sources(exact_item, source.key),
    )


def _parse_optional_int(value: object) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return None


async def fetch_movie_detail(source_key: str, movie_id: str) -> MovieDetail:
    source = get_movie_source(source_key)
    if not source.detail_available:
        raise MovieSourceError("量子来源暂不支持详情与播放")
    return await _fetch_detail_item(source, movie_id)


async def _apply_source_hot_sort(
    source: MovieSource,
    items: list[MovieCatalogItem],
) -> tuple[list[MovieCatalogItem], bool]:
    candidates = items[:HOT_CANDIDATE_LIMIT]
    if not candidates:
        return items, False
    semaphore = asyncio.Semaphore(HOT_CONCURRENCY)

    async def load_hits(
        item: MovieCatalogItem,
    ) -> tuple[MovieCatalogItem, int | None] | None:
        async with semaphore:
            try:
                detail = await _fetch_detail_item(source, item.movie_id)
            except (MovieSourceError, httpx.HTTPError):
                return None
            return item, detail.hits

    details = await asyncio.gather(*(load_hits(item) for item in candidates))
    if any(detail is None or detail[1] is None for detail in details):
        return items, False

    hits_by_identity = {
        (item.source_site, item.movie_id): hits
        for detail in details
        if detail is not None
        for item, hits in [detail]
        if hits is not None
    }
    enriched = [
        item.model_copy(
            update={"hits": hits_by_identity[(item.source_site, item.movie_id)]}
        )
        for item in candidates
    ]
    ranked = sorted(
        enriched,
        key=lambda item: (
            item.hits if item.hits is not None else -1,
            _parse_datetime(item.updated_at) or datetime.min,
        ),
        reverse=True,
    )
    return ranked + items[HOT_CANDIDATE_LIMIT:], True


async def fetch_catalog(
    *,
    page: int,
    source_key: str,
    category: str,
    time_range: str,
    year: int | None,
    sort: str,
    content_kind: str = "",
    query: str = "",
) -> MovieCatalogPage:
    if source_key != "all":
        get_movie_source(source_key)
    if sort == "hot" and (
        source_key == "all" or not get_movie_source(source_key).hot_available
    ):
        raise MovieSourceError("热门排序仅支持暴风或 360 单源目录")

    selected_sources = (
        list(PLAYABLE_MOVIE_SOURCES)
        if source_key == "all"
        else [get_movie_source(source_key)]
    )
    quota = (
        AGGREGATE_SOURCE_QUOTA if source_key == "all" else SINGLE_SOURCE_QUOTA
    )
    try:
        async with httpx.AsyncClient(
            headers={"User-Agent": USER_AGENT},
            timeout=CATALOG_TIMEOUT,
        ) as client:
            class_results = await asyncio.gather(
                *[
                    _fetch_source_categories(client, source)
                    for source in selected_sources
                ],
                return_exceptions=True,
            )
            class_batches = {
                source.key: classes
                for source, classes in zip(selected_sources, class_results)
                if isinstance(classes, list)
            }
            catalog_tasks = [
                _fetch_catalog_source(
                    client,
                    source,
                    page,
                    quota,
                    source_key,
                    category,
                    (
                        (
                            _source_category_type_id(
                                class_batches.get(source.key, []),
                                category,
                            )
                            or None
                        )
                        if category
                        else _source_content_kind_type_id(
                            class_batches.get(source.key, []),
                            content_kind,
                        )
                    ),
                    time_range,
                    year,
                    query,
                )
                for source in selected_sources
            ]
            batches = await asyncio.gather(*catalog_tasks, return_exceptions=True)
    except httpx.HTTPError as exc:
        raise MovieSourceError(f"片库加载失败: {exc}") from exc

    successful_pages: list[_CatalogSourcePage] = []
    source_statuses: list[MovieSourceStatus] = []
    for source, batch in zip(selected_sources, batches):
        if isinstance(batch, BaseException):
            source_statuses.append(
                MovieSourceStatus(
                    source_site=source.key,
                    source_name=source.name,
                    status="failed",
                )
            )
            continue
        successful_pages.append(batch)
        source_statuses.append(
            MovieSourceStatus(
                source_site=source.key,
                source_name=source.name,
                status="ok",
            )
        )

    partial = len(successful_pages) != len(selected_sources)
    upstream_has_more = any(batch.has_more for batch in successful_pages)
    has_more = not partial and upstream_has_more
    facet_items = [item for batch in successful_pages for item in batch.facet_items]
    categories = _build_categories_from_classes(
        class_batches,
        source_key,
        successful_pages,
        content_kind,
    )
    content_kinds = _build_content_kinds(class_batches)
    items = _round_robin_catalog_items(successful_pages, CATALOG_PAGE_SIZE)
    sort_applied = "updated_desc"
    hot_status = ""
    if sort == "hot" and successful_pages and not partial:
        items, hot_ready = await _apply_source_hot_sort(selected_sources[0], items)
        if hot_ready:
            sort_applied = "hot"
            hot_status = "ready"
        else:
            hot_status = "fallback"

    return MovieCatalogPage(
        items=items,
        page=page,
        page_size=CATALOG_PAGE_SIZE,
        source_site=source_key,
        source_quota=quota,
        partial=partial,
        upstream_has_more=upstream_has_more,
        has_more=has_more,
        source_statuses=source_statuses,
        categories=categories,
        content_kinds=content_kinds,
        years=_build_years(facet_items),
        sort_applied=sort_applied,
        hot_status=hot_status,
    )


async def _fetch_site(
    client: httpx.AsyncClient, site: str, keyword: str
) -> list[MovieSearchResult]:
    response = await client.get(
        f"{site.rstrip('/')}{SEARCH_PATH}",
        params={"ac": "videolist", "wd": keyword},
    )
    response.raise_for_status()
    payload = response.json()
    results = []
    for item in payload.get("list") or []:
        try:
            parsed = _parse_vod_item(site, item)
        except Exception:  # noqa: BLE001 - 单条脏数据不阻塞整体
            continue
        if parsed.name and parsed.play_sources:
            results.append(parsed)
    return results


async def search_movie(keyword: str) -> list[MovieSearchResult]:
    keyword = keyword.strip()
    if not keyword:
        return []

    legacy_sites = [
        site.strip()
        for site in settings.movie_source_sites.split(",")
        if site.strip()
    ]
    if not legacy_sites:
        return []

    headers = {"User-Agent": USER_AGENT}
    async with httpx.AsyncClient(headers=headers, timeout=SEARCH_TIMEOUT) as client:
        batches = await asyncio.gather(
            *[_fetch_site(client, site, keyword) for site in legacy_sites],
            return_exceptions=True,
        )

    results: list[MovieSearchResult] = []
    for site, batch in zip(legacy_sites, batches):
        if isinstance(batch, BaseException):
            print(f"[movie_source] {site} 搜索失败: {batch}")
            continue
        results.extend(batch)
    return results


def rewrite_m3u8(content: str, base_url: str, via_proxy: bool = False) -> str:
    is_master = "#EXT-X-STREAM-INF" in content
    lines: list[str] = []
    for line in content.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            lines.append(line)
            continue
        absolute = urljoin(base_url, stripped)
        resolved_url = (
            _proxy_url(absolute, via_proxy) if is_master or via_proxy else absolute
        )
        lines.append(resolved_url)
    return "\n".join(lines) + "\n"

def _remote_headers(url: str) -> dict[str, str]:
    return {
        "User-Agent": USER_AGENT,
        "Referer": quote(url, safe=":/?&=%"),
    }



def _proxy_url(url: str, via_proxy: bool = False) -> str:
    suffix = "&via=1" if via_proxy else ""
    return f"/api/v1/movies/proxy?u={quote(url, safe='')}{suffix}"


async def fetch_m3u8(url: str) -> tuple[str, str]:
    if not _is_safe_remote(url):
        raise MovieSourceError("不允许的播放地址")
    async with httpx.AsyncClient(
        headers=_remote_headers(url),
        timeout=PROXY_TIMEOUT,
        follow_redirects=True,
    ) as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.text, str(response.url)


async def fetch_remote_bytes(url: str) -> tuple[bytes, str]:
    if not _is_safe_remote(url):
        raise MovieSourceError("不允许的播放地址")
    async with httpx.AsyncClient(
        headers=_remote_headers(url),
        timeout=PROXY_TIMEOUT,
        follow_redirects=True,
    ) as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.content, response.headers.get("content-type", "video/mp2t")
