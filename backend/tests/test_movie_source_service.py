from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

from app.schemas.movie import MovieCatalogItem
from app.services.movie_source_service import (
    MOVIE_SOURCES,
    MovieSourceError,
    _build_categories_from_classes,
    _CatalogSourcePage,
    _is_safe_remote,
    _parse_catalog_item,
    _parse_episodes,
    _parse_play_sources,
    _remote_headers,
    _source_category_type_id,
    fetch_catalog,
    fetch_movie_detail,
    rewrite_m3u8,
)
from tests.support import BackendTestCase

MASTER_M3U8 = """#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720
720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=4000000
1080p/index.m3u8
"""

MEDIA_M3U8 = """#EXTM3U
#EXT-X-TARGETDURATION:10
#EXTINF:10,
seg-001.ts
#EXTINF:10,
/sub/dir/seg-002.ts
"""


def catalog_item(source_key: str, movie_id: str) -> MovieCatalogItem:
    source = next(source for source in MOVIE_SOURCES if source.key == source_key)
    return MovieCatalogItem(
        source_site=source.key,
        source_name=source.name,
        movie_id=movie_id,
        name=f"{source.key}-{movie_id}",
        type_id="1",
        type_name="动作片",
        updated_at="2026-09-08 10:00:00",
        detail_available=source.detail_available,
    )


class MovieSourceServiceTestCase(BackendTestCase):
    def test_parse_episodes_assigns_stable_route_and_episode_ids(self) -> None:
        episodes = _parse_episodes(
            "第01集$https://a/1.m3u8#第02集$https://a/2.m3u8",
            route_index=3,
        )
        self.assertEqual([episode.id for episode in episodes], ["3:0", "3:1"])
        self.assertEqual(episodes[0].label, "第01集")
        self.assertEqual(episodes[1].url, "https://a/2.m3u8")

    def test_parse_catalog_keeps_list_entry_without_play_url(self) -> None:
        item = {
            "vod_id": 9,
            "vod_name": "今日动画",
            "type_id": 18,
            "type_name": "国产动漫",
            "vod_time": "2026-09-08 10:00:00",
            "vod_remarks": "更新至第5集",
        }
        result = _parse_catalog_item(MOVIE_SOURCES[0], item)
        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result.source_site, "bfzy")
        self.assertEqual(result.movie_id, "9")
        self.assertEqual(result.type_name, "国产动漫")
        self.assertTrue(result.detail_available)

    def test_parse_play_sources_keeps_real_episode_urls(self) -> None:
        item = {
            "vod_play_from": "bfzym3u8$$$lzm3u8",
            "vod_play_url": (
                "第01集$https://a/1.m3u8#第02集$https://a/2.m3u8"
                "$$$第01集$https://b/1.m3u8"
            ),
        }
        sources = _parse_play_sources(item, "bfzy")
        self.assertEqual(len(sources), 2)
        self.assertEqual(sources[0].id, "0")
        self.assertEqual(sources[1].episodes[0].url, "https://b/1.m3u8")

    def test_anime_category_maps_to_source_root_type_id(self) -> None:
        classes = [
            {"type_id": 1, "type_pid": 0, "type_name": "电影片"},
            {"type_id": 4, "type_pid": 0, "type_name": "动漫片"},
            {"type_id": 18, "type_pid": 4, "type_name": "国产动漫"},
        ]
        self.assertEqual(_source_category_type_id(classes, "anime"), "4")
        self.assertEqual(_source_category_type_id(classes, "国产动漫"), "18")

    def test_category_list_collapses_anime_subtypes(self) -> None:
        categories = _build_categories_from_classes(
            {
                "bfzy": [
                    {"type_id": 4, "type_name": "动漫片"},
                    {"type_id": 18, "type_name": "国产动漫"},
                    {"type_id": 21, "type_name": "动作片"},
                ]
            },
            "all",
            [],
        )
        self.assertEqual(
            [category.label for category in categories],
            ["动漫", "动作片"],
        )

    def test_catalog_round_robin_keeps_playable_sources(self) -> None:
        async def fake_fetch(_client, source, _page, _quota, *_args):
            items = [catalog_item(source.key, str(index)) for index in range(1, 13)]
            return _CatalogSourcePage(source, items, items, [], True)

        with (
            patch(
                "app.services.movie_source_service._fetch_catalog_source",
                side_effect=fake_fetch,
            ),
            patch(
                "app.services.movie_source_service._fetch_source_categories",
                new=AsyncMock(return_value=[]),
            ),
        ):
            result = asyncio.run(
                fetch_catalog(
                    page=1,
                    source_key="all",
                    category="",
                    time_range="all",
                    year=None,
                    sort="updated_desc",
                )
            )

        self.assertEqual(len(result.items), 24)
        self.assertEqual(
            [item.source_site for item in result.items[:6]],
            ["bfzy", "360", "bfzy", "360", "bfzy", "360"],
        )
        self.assertNotIn("lzi", [item.source_site for item in result.items])
        self.assertTrue(result.has_more)
        self.assertFalse(result.partial)

    def test_catalog_failure_locks_page_progress(self) -> None:
        async def fake_fetch(_client, source, _page, _quota, *_args):
            if source.key == "bfzy":
                raise MovieSourceError("upstream unavailable")
            item = catalog_item(source.key, "1")
            return _CatalogSourcePage(source, [item], [item], [], True)

        with (
            patch(
                "app.services.movie_source_service._fetch_catalog_source",
                side_effect=fake_fetch,
            ),
            patch(
                "app.services.movie_source_service._fetch_source_categories",
                new=AsyncMock(return_value=[]),
            ),
        ):
            result = asyncio.run(
                fetch_catalog(
                    page=1,
                    source_key="all",
                    category="",
                    time_range="all",
                    year=None,
                    sort="updated_desc",
                )
            )

        self.assertTrue(result.partial)
        self.assertTrue(result.upstream_has_more)
        self.assertFalse(result.has_more)
        failed = next(
            status for status in result.source_statuses if status.source_site == "bfzy"
        )
        self.assertEqual(failed.status, "failed")

    def test_lzi_detail_is_blocked_before_upstream_request(self) -> None:
        with self.assertRaisesRegex(MovieSourceError, "量子来源"):
            asyncio.run(fetch_movie_detail("lzi", "123"))

    def test_rewrite_master_routes_children_through_proxy(self) -> None:
        rewritten = rewrite_m3u8(
            MASTER_M3U8, "https://cdn.example.com/movie/master.m3u8"
        )
        self.assertIn("/api/v1/movies/proxy?u=https%3A%2F%2Fcdn.example.com", rewritten)
        self.assertIn("720p%2Findex.m3u8", rewritten)
        self.assertIn("1080p%2Findex.m3u8", rewritten)

    def test_rewrite_media_via_proxy_routes_segments_through_server(self) -> None:
        rewritten = rewrite_m3u8(
            MEDIA_M3U8,
            "https://cdn.example.com/movie/720p/index.m3u8",
            via_proxy=True,
        )
        self.assertIn("/api/v1/movies/proxy?u=https%3A%2F%2Fcdn.example.com", rewritten)
        self.assertIn("via=1", rewritten)
        self.assertIn("seg-001.ts", rewritten)

    def test_remote_headers_encode_unicode_referer(self) -> None:
        headers = _remote_headers("https://cdn.example.com/video/第01集/index.m3u8")
        self.assertNotIn("第", headers["Referer"])
        self.assertIn("%E7%AC%AC01%E9%9B%86", headers["Referer"])

    def test_is_safe_remote_blocks_private_networks(self) -> None:
        self.assertTrue(_is_safe_remote("https://cdn.example.com/a.m3u8"))
        self.assertFalse(_is_safe_remote("http://127.0.0.1/a.m3u8"))
        self.assertFalse(_is_safe_remote("http://localhost/a.m3u8"))
        self.assertFalse(_is_safe_remote("http://192.168.1.1/a.m3u8"))
        self.assertFalse(_is_safe_remote("file:///etc/passwd"))

