from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.movie import MovieCatalogItem, MovieCatalogPage, MovieDetail, MoviePlaybackSample
from tests.support import BackendTestCase


class MoviesApiTestCase(BackendTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.client = TestClient(create_app())

    def tearDown(self) -> None:
        self.client.close()
        super().tearDown()

    def test_catalog_rejects_unknown_source_and_aggregate_hot(self) -> None:
        unknown = self.client.get("/api/v1/movies/catalog?source_site=unknown")
        aggregate_hot = self.client.get(
            "/api/v1/movies/catalog?source_site=all&sort=hot"
        )

        self.assertEqual(unknown.status_code, 422)
        self.assertEqual(aggregate_hot.status_code, 422)


    def test_catalog_rejects_legacy_limit_override(self) -> None:
        response = self.client.get("/api/v1/movies/catalog?limit=40")

        self.assertEqual(response.status_code, 422)
    def test_catalog_returns_fixed_page_contract(self) -> None:
        item = MovieCatalogItem(
            source_site="bfzy",
            source_name="暴风",
            movie_id="1",
            name="测试影片",
            type_name="动作片",
            detail_available=True,
        )
        page = MovieCatalogPage(
            items=[item],
            page=1,
            page_size=24,
            source_site="bfzy",
            source_quota=24,
            partial=False,
            upstream_has_more=True,
            has_more=True,
            sort_applied="updated_desc",
        )
        with patch(
            "app.api.endpoints.movies.fetch_catalog",
            new=AsyncMock(return_value=page),
        ) as fetch_catalog:
            response = self.client.get("/api/v1/movies/catalog?source_site=bfzy")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["page_size"], 24)
        self.assertEqual(response.json()["items"][0]["source_site"], "bfzy")
        fetch_catalog.assert_awaited_once()

    def test_detail_forwards_exact_source_and_movie_id(self) -> None:
        for source in ("bfzy", "360", "hongniu", "haohua", "iqiyi", "qilin"):
            with self.subTest(source=source):
                detail = MovieDetail(source_site=source, source_name=source, movie_id="99", name="精确影片")
                with patch("app.api.endpoints.movies.fetch_movie_detail", new=AsyncMock(return_value=detail)) as fetch_detail:
                    response = self.client.get(f"/api/v1/movies/detail?source_site={source}&movie_id=99")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["movie_id"], "99")
                fetch_detail.assert_awaited_once_with(source, "99")

    def test_lzi_detail_is_clear_and_does_not_call_service(self) -> None:
        with patch(
            "app.api.endpoints.movies.fetch_movie_detail",
            new=AsyncMock(),
        ) as fetch_detail:
            response = self.client.get(
                "/api/v1/movies/detail?source_site=lzi&movie_id=99"
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "量子来源暂不支持详情与播放"})
        fetch_detail.assert_not_awaited()

    def test_detail_rejects_url_source_key(self) -> None:
        response = self.client.get(
            "/api/v1/movies/detail?source_site=https%3A%2F%2Fbfzyapi.com&movie_id=99"
        )

        self.assertEqual(response.status_code, 422)

    def test_proxy_rewrites_encrypted_key_and_serves_key_bytes(self) -> None:
        playlist = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.key"\n#EXTINF:6,\nsegment.ts\n'
        with patch(
            "app.api.endpoints.movies.fetch_m3u8",
            new=AsyncMock(return_value=(playlist, "https://cdn.example.com/video/index.m3u8")),
        ):
            response = self.client.get("/api/v1/movies/proxy", params={"u": "https://cdn.example.com/video/index.m3u8", "via": "1"})
        self.assertEqual(response.status_code, 200)
        self.assertIn('key.key&via=1', response.text)
        key = b"0123456789abcdef"
        with patch(
            "app.api.endpoints.movies.fetch_remote_bytes",
            new=AsyncMock(return_value=(key, "application/octet-stream")),
        ):
            response = self.client.get("/api/v1/movies/proxy", params={"u": "https://cdn.example.com/video/key.key", "via": "1"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, key)

    def test_playback_sample_returns_metadata_without_downloading_media(self) -> None:
        sample = MoviePlaybackSample(duration=120, segment_duration=6, segment_url="https://cdn.example.com/segment.ts")
        with patch("app.api.endpoints.movies.fetch_playback_sample", new=AsyncMock(return_value=sample)) as fetch:
            response = self.client.get("/api/v1/movies/sample", params={"u": "https://cdn.example.com/a.m3u8", "position": 42})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), sample.model_dump())
        fetch.assert_awaited_once_with("https://cdn.example.com/a.m3u8", 42)
