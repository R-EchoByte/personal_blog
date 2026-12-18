from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class MovieEpisode(BaseModel):
    id: str = ""
    label: str
    url: str


class PlaySource(BaseModel):
    id: str = ""
    name: str
    episodes: list[MovieEpisode] = Field(default_factory=list)


class MovieSearchResult(BaseModel):
    """遗留搜索响应；source_site 保持上游 URL 以维持现有 API 兼容。"""

    source_site: str
    source_name: str
    movie_id: str
    name: str
    cover: str = ""
    year: str = ""
    category: str = ""
    remark: str = ""
    play_sources: list[PlaySource] = Field(default_factory=list)


class MovieFacet(BaseModel):
    value: str
    label: str


class MovieSourceStatus(BaseModel):
    source_site: str
    source_name: str
    status: Literal["ok", "failed"]


class MovieCatalogItem(BaseModel):
    source_site: str
    source_name: str
    movie_id: str
    name: str
    cover: str = ""
    type_id: str = ""
    type_name: str = "其他"
    updated_at: str = ""
    remark: str = ""
    detail_available: bool
    hits: int | None = None


class MovieCatalogPage(BaseModel):
    items: list[MovieCatalogItem] = Field(default_factory=list)
    page: int
    page_size: int
    source_site: str
    content_kinds: list[MovieFacet] = Field(default_factory=list)
    source_quota: int
    partial: bool
    upstream_has_more: bool
    has_more: bool
    source_statuses: list[MovieSourceStatus] = Field(default_factory=list)
    categories: list[MovieFacet] = Field(default_factory=list)
    years: list[int] = Field(default_factory=list)
    sort_applied: Literal["updated_desc", "hot"]
    hot_status: Literal["", "ready", "fallback"] = ""


class MovieDetail(BaseModel):
    source_site: str
    source_name: str
    movie_id: str
    name: str
    cover: str = ""
    type_id: str = ""
    type_name: str = "其他"
    updated_at: str = ""
    remark: str = ""
    hits: int | None = None
    play_sources: list[PlaySource] = Field(default_factory=list)


class MoviePlaybackSample(BaseModel):
    duration: float
    segment_duration: float
    segment_url: str
