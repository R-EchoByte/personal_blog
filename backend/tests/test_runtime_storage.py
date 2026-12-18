from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi import UploadFile
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.admin_auth_models import CurrentAccount
from app.services.resource_service import save_uploaded_resource


class RuntimeStorageTestCase(unittest.TestCase):
    def test_frozen_update_keeps_downloads_and_serves_new_bundle_assets(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            installation = root / "installation"
            installation.mkdir()
            executable = installation / "personal_blog"
            old_bundle = root / "old_bundle"
            new_bundle = root / "new_bundle"
            for bundle, content in ((old_bundle, "old page"), (new_bundle, "new page")):
                frontend = bundle / "frontend_dist"
                (frontend / "assets").mkdir(parents=True)
                (frontend / "index.html").write_text(content, encoding="utf-8")
                (frontend / "assets" / "store.css").write_text("body{color:orange}", encoding="utf-8")
            with patch.object(sys, "frozen", True, create=True), patch.object(
                sys, "executable", str(executable)
            ), patch.object(sys, "_MEIPASS", str(old_bundle), create=True):
                resource = save_uploaded_resource(
                    owner=CurrentAccount(username="alice", role="user"),
                    file=UploadFile(file=BytesIO(b"durable package"), filename="stable.zip"),
                    kind="tool", name="Stable app", summary="Survives updates",
                    category="系统", platforms=["Windows"], tags=[], note="",
                )
            shutil.rmtree(old_bundle)
            with patch.object(sys, "frozen", True, create=True), patch.object(
                sys, "executable", str(executable)
            ), patch.object(sys, "_MEIPASS", str(new_bundle), create=True):
                with TestClient(create_app()) as client:
                    items = client.get("/api/v1/resources").json()["items"]
                    self.assertEqual(items[0]["id"], resource.id)
                    self.assertEqual(client.get(resource.download_url).content, b"durable package")
                    self.assertEqual(client.get("/software/stable").text, "new page")
                    self.assertEqual(client.get("/assets/store.css").text, "body{color:orange}")
