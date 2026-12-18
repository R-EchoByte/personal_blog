from __future__ import annotations

import hashlib
from io import BytesIO

from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.settings import settings
from app.main import create_app
from app.schemas.software import ResourceUpdateRequest, SoftwareMetadata
from app.services.admin_auth_models import CurrentAccount
from app.services.resource_service import (
    _read_metadata,
    _write_metadata,
    list_resources,
    resolve_public_file,
    save_uploaded_resource,
    update_resource,
)
from tests.support import BackendTestCase


class SoftwareStoreTestCase(BackendTestCase):
    def upload(self, filename="one.zip", metadata=None, owner=None, platform="Windows"):
        return save_uploaded_resource(
            owner=owner or CurrentAccount(username="alice", role="user"),
            file=UploadFile(file=BytesIO(b"package content"), filename=filename),
            kind="tool", name="One App", summary="Useful app", category="开发",
            platforms=[platform], tags=["工具"], note="Install instructions",
            metadata=metadata,
        )

    def test_multiple_platform_versions_share_app_but_keep_package_fields(self):
        first = self.upload(metadata=SoftwareMetadata(version="1.0", architecture="x64"))
        second = self.upload("two.dmg", SoftwareMetadata(
            software_id=first.software_id, version="2.0", architecture="ARM64",
        ), platform="macOS")
        self.assertEqual(second.software_id, first.software_id)
        self.assertEqual(second.platforms, ["macOS"])
        self.assertEqual(second.architecture, "ARM64")
        self.assertEqual(second.version, "2.0")
        self.assertEqual(first.sha256, hashlib.sha256(b"package content").hexdigest())
        self.assertEqual(resolve_public_file("tools", "one.zip").read_bytes(), b"package content")
        self.assertEqual(resolve_public_file("tools", "two.dmg").read_bytes(), b"package content")

    def test_app_updates_propagate_without_rewriting_other_versions(self):
        owner = CurrentAccount(username="alice", role="user")
        first = self.upload(metadata=SoftwareMetadata(version="1.0"))
        second = self.upload("two.zip", SoftwareMetadata(software_id=first.software_id, version="2.0"))
        update_resource(second.id, owner, ResourceUpdateRequest(
            name="Renamed App", description="Detailed description", featured=True,
            version="2.1", architecture="ARM64", screenshots=["https://example.com/shot.png"],
        ))
        records = {item.id: item for item in list_resources()}
        self.assertEqual(records[first.id].name, "Renamed App")
        self.assertEqual(records[first.id].description, "Detailed description")
        self.assertTrue(records[first.id].featured)
        self.assertEqual(records[first.id].version, "1.0")
        self.assertEqual(records[first.id].architecture, "")
        self.assertEqual(records[second.id].version, "2.1")
        self.assertEqual(records[second.id].screenshots, ["https://example.com/shot.png"])

    def test_other_owner_cannot_update_or_append_to_app(self):
        first = self.upload()
        other = CurrentAccount(username="bob", role="user")
        with self.assertRaises(HTTPException) as update:
            update_resource(first.id, other, ResourceUpdateRequest(name="Hijacked"))
        self.assertEqual(update.exception.status_code, 403)
        with self.assertRaises(HTTPException) as append:
            self.upload("foreign.zip", SoftwareMetadata(software_id=first.software_id), other)
        self.assertEqual(append.exception.status_code, 403)
        self.assertEqual(list_resources()[0].name, "One App")
        with self.assertRaises(HTTPException) as missing:
            resolve_public_file("tools", "foreign.zip")
        self.assertEqual(missing.exception.status_code, 404)

    def test_legacy_resources_keep_urls_without_invented_version_or_checksum(self):
        first = self.upload()
        records = _read_metadata()
        for field in [*SoftwareMetadata.model_fields, "sha256", "updated_at"]:
            records[0].pop(field, None)
        _write_metadata(records)
        legacy = list_resources()[0]
        self.assertEqual(legacy.software_id, first.id)
        self.assertEqual(legacy.download_url, first.download_url)
        self.assertEqual(legacy.version, "")
        self.assertEqual(legacy.sha256, "")
        self.assertEqual(legacy.updated_at, legacy.created_at)

    def test_invalid_upload_does_not_leave_file_or_metadata(self):
        with self.assertRaises(HTTPException):
            save_uploaded_resource(
                owner=CurrentAccount(username="alice", role="user"),
                file=UploadFile(file=BytesIO(b"content"), filename="invalid.zip"),
                kind="tool", name=" ", summary="Summary", category="开发",
                platforms=["Windows"], tags=[], note="",
            )
        self.assertEqual(list_resources(), [])
        with self.assertRaises(HTTPException):
            resolve_public_file("tools", "invalid.zip")

    def test_script_urls_are_rejected_in_metadata(self):
        for field in ("homepage_url", "icon_url"):
            with self.subTest(field=field), self.assertRaises(ValidationError):
                SoftwareMetadata(**{field: "javascript:alert(1)"})
        with self.assertRaises(ValidationError):
            SoftwareMetadata(screenshots=["data:image/svg+xml,test"])

    def test_duplicate_filename_preserves_existing_file(self):
        first = self.upload()
        with self.assertRaises(HTTPException) as duplicate:
            self.upload()
        self.assertEqual(duplicate.exception.status_code, 409)
        self.assertEqual(resolve_public_file("tools", "one.zip").read_bytes(), b"package content")
        self.assertEqual(list_resources()[0].sha256, first.sha256)

    def test_upload_and_patch_contract_requires_auth_and_persists_details(self):
        with TestClient(create_app()) as client:
            login = client.post("/api/v1/admin/login", json={
                "username": settings.admin_username, "password": settings.admin_password,
            })
            self.assertEqual(login.status_code, 200)
            headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
            uploaded = client.post("/api/v1/admin/resources/upload", headers=headers,
                data={"kind": "tool", "name": "App", "summary": "Summary", "category": "系统",
                      "platforms": "Windows", "version": "3.0", "architecture": "x64",
                      "developer": "Developer", "screenshots": "https://example.com/a.png"},
                files={"file": ("api.zip", b"api content", "application/zip")})
            self.assertEqual(uploaded.status_code, 200, uploaded.text)
            resource = uploaded.json()["item"]
            self.assertEqual(resource["version"], "3.0")
            self.assertEqual(resource["sha256"], hashlib.sha256(b"api content").hexdigest())
            path = f"/api/v1/admin/resources/{resource['id']}"
            denied = client.patch(path, json={"name": "Changed"})
            self.assertEqual(denied.status_code, 401)
            updated = client.patch(path, headers=headers, json={"description": "New description", "featured": True})
            self.assertEqual(updated.status_code, 200, updated.text)
            public = client.get("/api/v1/resources").json()["items"][0]
            self.assertEqual(public["description"], "New description")
            self.assertTrue(public["featured"])
            self.assertEqual(public["version"], "3.0")
            bad = client.patch(path, headers=headers, json={"icon_url": "javascript:alert(1)"})
            self.assertEqual(bad.status_code, 422)
