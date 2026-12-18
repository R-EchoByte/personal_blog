from __future__ import annotations

from urllib.parse import parse_qs, urlparse

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from httpx import HTTPError

from app.schemas.movie import MovieCatalogPage, MovieDetail, MoviePlaybackSample, MovieSearchResult
from app.services.movie_source_service import (
    CONTENT_KIND_RULES,
    SOURCE_BY_KEY,
    MovieNotFoundError,
    MovieSourceError,
    fetch_catalog,
    fetch_m3u8,
    fetch_movie_detail,
    fetch_playback_sample,
    fetch_remote_bytes,
    rewrite_m3u8,
    search_movie,
)

router = APIRouter()

SEGMENT_SUFFIXES = (
    ".ts",
    ".m4s",
    ".mp4",
    ".key",
    ".aac",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
)
COVER_SUFFIXES = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")
SOURCE_KEYS = {"all", *SOURCE_BY_KEY}
TIME_RANGES = {"all", "24h", "7d", "30d"}
SORTS = {"updated_desc", "hot"}


def _validate_remote_url(u: str) -> None:
    parsed = urlparse(u)
    if parsed.scheme not in {"http", "https"}:
        raise MovieSourceError("仅支持 http/https 播放地址")
    if parsed.path.endswith(".m3u8"):
        return
    query_values = [
        value for values in parse_qs(parsed.query).values() for value in values
    ]
    if parsed.path.endswith("/"):
        return
    if parsed.path.lower().endswith(SEGMENT_SUFFIXES):
        return
    if any(value.endswith(".m3u8") for value in query_values):
        return
    raise MovieSourceError("仅支持 m3u8 或视频分片地址")


def _validate_cover_url(u: str) -> None:
    parsed = urlparse(u)
    if parsed.scheme not in {"http", "https"}:
        raise MovieSourceError("仅支持 http/https 封面地址")
    if not parsed.path.lower().endswith(COVER_SUFFIXES):
        raise MovieSourceError("仅支持图片封面地址")


def _validate_catalog_query(
    source_site: str,
    time_range: str,
    sort: str,
    category: str,
    content_kind: str,
) -> None:
    if source_site not in SOURCE_KEYS:
        raise HTTPException(status_code=422, detail="未知影视来源")
    if time_range not in TIME_RANGES:
        raise HTTPException(status_code=422, detail="不支持的更新时间范围")
    if sort not in SORTS:
        raise HTTPException(status_code=422, detail="不支持的目录排序方式")
    if sort == "hot" and source_site not in {"bfzy", "360"}:
        raise HTTPException(status_code=422, detail="热门排序仅支持暴风或 360 单源目录")
    if category and len(category) > 80:
        raise HTTPException(status_code=422, detail="分类条件过长")
    if content_kind and content_kind not in CONTENT_KIND_RULES:
        raise HTTPException(status_code=422, detail="不支持的影视种类")


@router.get("/movies/catalog", response_model=MovieCatalogPage)
async def catalog(
    page: int = Query(default=1, ge=1, le=100),
    source_site: str = Query(default="all", max_length=16),
    category: str = Query(default="", max_length=80),
    content_kind: str = Query(default="", max_length=20),
    time_range: str = Query(default="all", max_length=8),
    year: int | None = Query(default=None, ge=2000, le=2100),
    sort: str = Query(default="updated_desc", max_length=20),
    query: str = Query(default="", max_length=80),
    limit: str | None = Query(default=None, include_in_schema=False),
) -> MovieCatalogPage:
    if limit is not None:
        raise HTTPException(status_code=422, detail="目录页大小固定为 24")
    _validate_catalog_query(source_site, time_range, sort, category, content_kind)
    try:
        return await fetch_catalog(
            page=page,
            source_key=source_site,
            category=category,
            content_kind=content_kind,
            time_range=time_range,
            year=year,
            sort=sort,
            query=query.strip(),
        )
    except MovieSourceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/movies/detail", response_model=MovieDetail)
async def detail(
    source_site: str = Query(min_length=1, max_length=16),
    movie_id: str = Query(min_length=1, max_length=64),
) -> MovieDetail:
    if source_site not in SOURCE_KEYS - {"all"}:
        raise HTTPException(status_code=422, detail="未知影视来源")
    if source_site == "lzi":
        raise HTTPException(
            status_code=503,
            detail="量子来源暂不支持详情与播放",
        )
    try:
        return await fetch_movie_detail(source_site, movie_id)
    except MovieNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except MovieSourceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"详情请求失败: {exc}") from exc


@router.get("/movies/search", response_model=list[MovieSearchResult])
async def search(
    keyword: str = Query(min_length=1, max_length=80),
) -> list[MovieSearchResult]:
    return await search_movie(keyword)


@router.get("/movies/cover")
async def cover(u: str = Query(min_length=8)) -> Response:
    try:
        _validate_cover_url(u)
        body, content_type = await fetch_remote_bytes(u)
    except MovieSourceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"封面请求失败: {exc}") from exc

    if not content_type.startswith("image/"):
        raise HTTPException(status_code=502, detail="封面源未返回图片")
    return Response(
        content=body,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/movies/sample", response_model=MoviePlaybackSample)
async def playback_sample(u: str = Query(min_length=8), position: float = Query(default=30, ge=0)) -> MoviePlaybackSample:
    try:
        _validate_remote_url(u)
        return await fetch_playback_sample(u, position)
    except MovieSourceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"播放清单请求失败: {exc}") from exc


@router.get("/movies/proxy")
async def proxy(
    u: str = Query(min_length=8),
    via: str = Query(default=""),
) -> Response:
    try:
        _validate_remote_url(u)
        via_proxy = via == "1"
        if u.lower().split("?")[0].endswith(".m3u8"):
            content, final_url = await fetch_m3u8(u)
            return Response(
                content=rewrite_m3u8(content, final_url, via_proxy),
                media_type="application/vnd.apple.mpegurl",
                headers={"Cache-Control": "no-store"},
            )

        body, content_type = await fetch_remote_bytes(u)
        return Response(
            content=body,
            media_type=content_type,
            headers={"Cache-Control": "public, max-age=86400"},
        )
    except MovieSourceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"播放源请求失败: {exc}") from exc
