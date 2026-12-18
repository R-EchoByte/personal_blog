from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import httpx

from app.schemas.movie import MovieCatalogItem
from app.services.movie_source_service import (
    MOVIE_SOURCES,
    MovieSourceError,
    _class_cache,
    _catalog_payload_cache,
    _expand_type_filter,
    _fetch_category_group,
    _fetch_catalog_source,
    _fetch_source_categories_cached,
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
    fetch_playback_sample,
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
    def setUp(self) -> None:
        super().setUp()
        _class_cache.clear()
        self.addCleanup(_class_cache.clear)
        _catalog_payload_cache.clear()
        self.addCleanup(_catalog_payload_cache.clear)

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
            "vod_play_from": "bfzym3u8$$$lzm3u8$$$web",
            "vod_play_url": (
                "第01集$https://a/1.m3u8#第02集$https://a/2.m3u8"
                "$$$第01集$https://b/1.m3u8"
                "$$$正片$https://b/player/123"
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
        async def fake_fetch(_client, source, page, quota, *_args):
            start = (page - 1) * quota + 1
            items = [catalog_item(source.key, str(index)) for index in range(start, min(start + quota, 13))]
            return _CatalogSourcePage(source, items, items, [], page * quota < 12)

        with (
            patch("app.services.movie_source_service._fetch_catalog_source", side_effect=fake_fetch),
            patch("app.services.movie_source_service._fetch_source_categories", new=AsyncMock(return_value=[])),
        ):
            pages = [
                asyncio.run(fetch_catalog(page=page, source_key="all", category="", time_range="all", year=None, sort="updated_desc"))
                for page in range(1, 5)
            ]

        sources = ["bfzy", "360", "hongniu", "haohua", "iqiyi", "qilin"]
        self.assertEqual([item.source_site for item in pages[0].items[:len(sources)]], sources)
        actual = [(item.source_site, item.movie_id) for page in pages for item in page.items]
        expected = {(source, str(index)) for source in sources for index in range(1, 13)}
        self.assertEqual(set(actual), expected)
        self.assertEqual(len(actual), len(expected))
        self.assertTrue(pages[0].has_more)
        self.assertFalse(pages[-1].has_more)
        self.assertTrue(all(not page.partial for page in pages))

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

    def test_aggregate_pagination_keeps_every_item_and_final_partial_window(self) -> None:
        source = next(source for source in MOVIE_SOURCES if source.key == "bfzy")

        async def payload(_client, _source, page, *_args):
            return {
                "page": page,
                "pagecount": 3,
                "list": [
                    {"vod_id": index, "vod_name": f"影片{index}"}
                    for index in range((page - 1) * 20 + 1, min(page * 20, 60) + 1)
                ],
            }

        async def browse():
            return [
                await _fetch_catalog_source(
                    None, source, page, 12, "all", "", "", "all", None, ""
                )
                for page in range(1, 7)
            ]

        with patch("app.services.movie_source_service._fetch_catalog_payload", side_effect=payload):
            pages = asyncio.run(browse())
        identities = [item.movie_id for page in pages for item in page.items]
        self.assertEqual(len(identities), 60)
        self.assertEqual(set(identities), {str(index) for index in range(1, 61)})
        self.assertEqual([page.has_more for page in pages], [True, True, True, True, False, False])

    def test_category_cache_reuses_success_then_refreshes_expired_data(self) -> None:
        source = MOVIE_SOURCES[0]
        classes = [{"type_id": 1, "type_name": "电影"}]
        replacement = [{"type_id": 2, "type_name": "电视剧"}]

        async def fetch_twice():
            first = await _fetch_source_categories_cached(None, source)
            second = await _fetch_source_categories_cached(None, source)
            _class_cache[source.key] = (float("-inf"), classes)
            refreshed = await _fetch_source_categories_cached(None, source)
            return first, second, refreshed

        with patch(
            "app.services.movie_source_service._fetch_source_categories",
            new=AsyncMock(side_effect=[classes, replacement]),
        ) as fetch:
            first, second, refreshed = asyncio.run(fetch_twice())
        self.assertEqual((first, second, refreshed), (classes, classes, replacement))
        self.assertEqual(fetch.await_count, 2)

    def test_encrypted_media_resolves_key_and_init_in_both_playback_modes(self) -> None:
        playlist = '\n'.join([
            '#EXTM3U',
            '#EXT-X-KEY:METHOD=AES-128,URI="key.key"',
            '#EXT-X-MAP:URI="init.mp4"',
            '#EXTINF:6,',
            'segment.ts',
        ])
        direct = rewrite_m3u8(playlist, "https://cdn.example.com/movie/index.m3u8")
        relay = rewrite_m3u8(playlist, "https://cdn.example.com/movie/index.m3u8", True)
        self.assertIn('URI="https://cdn.example.com/movie/key.key"', direct)
        self.assertIn('URI="https://cdn.example.com/movie/init.mp4"', direct)
        self.assertIn('https://cdn.example.com/movie/segment.ts', direct)
        self.assertIn('URI="/api/v1/movies/proxy?u=https%3A%2F%2Fcdn.example.com%2Fmovie%2Fkey.key&via=1"', relay)
        self.assertIn('URI="/api/v1/movies/proxy?u=https%3A%2F%2Fcdn.example.com%2Fmovie%2Finit.mp4&via=1"', relay)

    def test_parent_category_keeps_all_descendants_across_sparse_pages(self) -> None:
        classes = [
            {"type_id": 1, "type_pid": 0, "type_name": "电影"},
            {"type_id": 6, "type_pid": 1, "type_name": "动作片"},
            {"type_id": 7, "type_pid": 1, "type_name": "喜剧片"},
        ]
        filter_ids = _expand_type_filter(classes, "1")
        self.assertEqual(_source_category_type_id(classes, "6"), "6")
        totals = {"1": 0, "6": 2, "7": 23}

        async def payload(_client, _source, page, type_id, _query):
            total = totals[type_id]
            return {
                "page": page, "pagecount": (total + 19) // 20, "total": total,
                "list": [
                    {"vod_id": f"{type_id}-{index}", "vod_name": f"影片{type_id}-{index}"}
                    for index in range((page - 1) * 20, min(page * 20, total))
                ],
            }

        async def browse():
            return [
                await _fetch_catalog_source(None, MOVIE_SOURCES[0], page, 12, "all", "", filter_ids, "all", None, "")
                for page in range(1, 8)
            ]

        with patch("app.services.movie_source_service._fetch_catalog_payload", side_effect=payload):
            pages = asyncio.run(browse())
        identities = [item.movie_id for page in pages for item in page.items]
        expected = {f"{type_id}-{index}" for type_id, total in totals.items() for index in range(total)}
        self.assertEqual(set(identities), expected)
        self.assertEqual(len(identities), len(expected))
        self.assertEqual([page.has_more for page in pages], [True] * 5 + [False, False])

    def test_parallel_category_requests_share_source_concurrency_limit(self) -> None:
        active = 0
        peak = 0

        async def respond(request):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0)
            active -= 1
            type_id = request.url.params["t"]
            return httpx.Response(200, json={
                "page": 1, "pagecount": 1, "total": 1,
                "list": [{"vod_id": type_id, "vod_name": f"影片{type_id}"}],
            })

        async def browse():
            async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
                return await asyncio.gather(
                    _fetch_category_group(client, MOVIE_SOURCES[0], 1, ["1", "2", "3"], "", 12),
                    _fetch_category_group(client, MOVIE_SOURCES[0], 1, ["4", "5", "6"], "", 12),
                )

        results = asyncio.run(browse())
        self.assertEqual(peak, 2)
        self.assertEqual({row["vod_id"] for result in results for row in result["list"]}, {"1", "2", "3", "4", "5", "6"})

    def test_slow_metadata_does_not_starve_current_page_items(self) -> None:
        async def respond(request):
            type_id = request.url.params["t"]
            if type_id in {"1", "2"}:
                await asyncio.Event().wait()
            return httpx.Response(200, json={
                "page": 1, "pagecount": 1, "total": 1,
                "list": [{"vod_id": type_id, "vod_name": f"影片{type_id}"}],
            })

        async def browse():
            async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
                return await _fetch_category_group(client, MOVIE_SOURCES[0], 1, ["5", "6", "1", "2"], "", 2)

        with patch("app.services.movie_source_service.CATALOG_TIMEOUT", 0.02):
            result = asyncio.run(browse())
        self.assertEqual({item["vod_id"] for item in result["list"]}, {"5", "6"})
        self.assertTrue(result["partial"])

    def test_failed_subcategory_preserves_other_categories_and_reports_partial(self) -> None:
        async def payload(_client, _source, page, type_id, _query):
            if type_id == "2":
                raise httpx.ReadTimeout("upstream timeout")
            return {"page": page, "pagecount": 1, "total": 1,
                    "list": [{"vod_id": type_id, "vod_name": f"影片{type_id}"}]}

        with patch("app.services.movie_source_service._fetch_catalog_payload", side_effect=payload):
            result = asyncio.run(_fetch_catalog_source(None, MOVIE_SOURCES[0], 1, 12, "all", "", "1,2,3", "all", None, ""))
        self.assertEqual({item.movie_id for item in result.items}, {"1", "3"})
        self.assertTrue(result.partial)

        with (
            patch("app.services.movie_source_service._fetch_catalog_source", new=AsyncMock(return_value=result)),
            patch("app.services.movie_source_service._fetch_source_categories", new=AsyncMock(return_value=[])),
        ):
            catalog = asyncio.run(fetch_catalog(page=1, source_key="bfzy", category="", time_range="all", year=None, sort="updated_desc"))
        self.assertEqual({item.movie_id for item in catalog.items}, {"1", "3"})
        self.assertTrue(catalog.partial)
        self.assertFalse(catalog.has_more)
        self.assertEqual(catalog.source_statuses[0].status, "failed")

    def test_search_discards_irrelevant_upstream_matches(self) -> None:
        payload = {"page": 1, "pagecount": 1, "list": [
            {"vod_id": "1", "vod_name": "流浪地球2"},
            {"vod_id": "2", "vod_name": "无关影片"},
            {"vod_id": "3", "vod_name": "流浪地球"},
        ]}
        async def search(query):
            return await _fetch_catalog_source(None, MOVIE_SOURCES[0], 1, 12, "all", "", "", "all", None, query)

        with patch("app.services.movie_source_service._fetch_catalog_payload", new=AsyncMock(return_value=payload)):
            matching = asyncio.run(search("流浪地球"))
            missing = asyncio.run(search("不存在的片名"))
        self.assertEqual({item.movie_id for item in matching.items}, {"1", "3"})
        self.assertEqual(missing.items, [])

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


    def test_default_catalog_does_not_wait_for_slow_classes_or_other_source(self) -> None:
        item = catalog_item("bfzy", "fast")

        async def classes(_client, _source):
            await asyncio.Event().wait()

        async def catalog(_client, source, *_args):
            if source.key == "360":
                await asyncio.Event().wait()
            return _CatalogSourcePage(source, [item], [item], [], True)

        with (
            patch("app.services.movie_source_service._fetch_source_categories", side_effect=classes),
            patch("app.services.movie_source_service._fetch_catalog_source", side_effect=catalog),
            patch("app.services.movie_source_service.DEFAULT_CATALOG_TIMEOUT", 0.02),
        ):
            result = asyncio.run(fetch_catalog(page=1, source_key="all", category="", time_range="all", year=None, sort="updated_desc"))
        self.assertEqual([entry.movie_id for entry in result.items], ["fast"])
        self.assertTrue(result.partial)
        self.assertEqual(
            [(status.source_site, status.status) for status in result.source_statuses],
            [(source.key, "failed" if source.key == "360" else "ok") for source in MOVIE_SOURCES if source.detail_available],
        )

    def test_playback_sample_resolves_master_and_target_segment(self) -> None:
        responses = [(MASTER_M3U8, "https://cdn.example.com/main.m3u8"), (MEDIA_M3U8, "https://cdn.example.com/720p/index.m3u8")]
        for position in (12, 999):
            with self.subTest(position=position), patch("app.services.movie_source_service.fetch_m3u8", new=AsyncMock(side_effect=responses)) as fetch:
                result = asyncio.run(fetch_playback_sample("https://cdn.example.com/main.m3u8", position))
            self.assertEqual(result.duration, 20)
            self.assertEqual(result.segment_duration, 10)
            self.assertEqual(result.segment_url, "https://cdn.example.com/sub/dir/seg-002.ts")
            self.assertEqual(fetch.await_args_list[1].args[0], "https://cdn.example.com/720p/index.m3u8")

    def test_playback_sample_rejects_private_segment_and_unsupported_playlist(self) -> None:
        for content in ("#EXTM3U\n#EXTINF:10,\nhttp://127.0.0.1/private.ts", "#EXTM3U\n#EXT-X-BYTERANGE:100@0\n#EXTINF:10,\nvideo.mp4", "not a playlist"):
            with self.subTest(content=content), patch("app.services.movie_source_service.fetch_m3u8", new=AsyncMock(return_value=(content, "https://cdn.example.com/a.m3u8"))):
                with self.assertRaises(MovieSourceError):
                    asyncio.run(fetch_playback_sample("https://cdn.example.com/a.m3u8", 0))
