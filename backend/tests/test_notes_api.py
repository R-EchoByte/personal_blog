from __future__ import annotations

import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.api.endpoints.admin import get_current_admin
from app.main import create_app
from app.services import note_sync_service as service
from app.services.admin_auth_models import CurrentAccount


def archive_bytes() -> bytes:
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w") as archive:
        archive.writestr(
            "R-EchoByte-note-abcdef1/目录/笔记.md", "# 标题\n\n正文 ![](图.png)",
        )
        archive.writestr("R-EchoByte-note-abcdef1/目录/图.png", b"image-content")
        archive.writestr("R-EchoByte-note-abcdef1/README.MD", "readme")
    return content.getvalue()


class NotesApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "snapshot.zip"
        self.patch = patch.object(service, "snapshot_path", return_value=self.path)
        self.patch.start()
        self.app = create_app()
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.client.close()
        self.patch.stop()
        self.directory.cleanup()

    def sign_in(self, role="system") -> None:
        self.app.dependency_overrides[get_current_admin] = lambda: CurrentAccount(
            username="reader", role=role,
        )

    def test_authentication_and_sync_permissions(self) -> None:
        self.assertEqual(self.client.get("/api/v1/notes").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/notes/sync").status_code, 401)
        self.sign_in("user")
        self.assertEqual(self.client.post("/api/v1/notes/sync").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/notes").json()["notes"], [])

    def test_sync_catalog_assets_and_preserve_previous_on_failure(self) -> None:
        self.sign_in()
        response = httpx.Response(
            200, content=archive_bytes(),
            request=httpx.Request("GET", service.ARCHIVE_URL),
        )
        with patch.object(service.httpx, "stream") as stream:
            stream.return_value.__enter__.return_value = response
            result = self.client.post("/api/v1/notes/sync")
        self.assertEqual(result.status_code, 200, result.text)
        payload = result.json()
        self.assertEqual(
            {note["id"] for note in payload["notes"]},
            {"目录/笔记.md", "README.MD"},
        )
        self.assertEqual(payload["commit"], "abcdef1")
        asset = self.client.get("/api/v1/notes/asset", params={"path": "目录/图.png"})
        self.assertEqual(asset.content, b"image-content")
        denied = self.client.get(
            "/api/v1/notes/asset", params={"path": "../secret"},
        )
        self.assertEqual(denied.status_code, 400)
        with patch.object(
            service.httpx, "stream", side_effect=httpx.ConnectError("offline"),
        ):
            self.assertEqual(self.client.post("/api/v1/notes/sync").status_code, 502)
        self.assertEqual(self.client.get("/api/v1/notes").json(), payload)
        with zipfile.ZipFile(self.path) as snapshot:
            self.assertTrue(json.loads(snapshot.comment)["syncedAt"])
