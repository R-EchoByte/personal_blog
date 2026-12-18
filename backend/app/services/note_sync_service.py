from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import threading
import zipfile
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath

import httpx
from fastapi import HTTPException

from app.core.runtime import get_backend_root
from app.core.settings import settings

ARCHIVE_URL = "https://codeload.github.com/R-EchoByte/note/legacy.zip/HEAD"
MAX_ARCHIVE = 512 * 1024 * 1024
MAX_CONTENT = 2 * 1024 * 1024 * 1024
_sync_lock = threading.Lock()


def snapshot_path() -> Path:
    root = (
        Path(sys.executable).resolve().parent
        if getattr(sys, "frozen", False) else get_backend_root()
    )
    directory = settings.notes_data_dir or str(root / "data" / "notes")
    return Path(directory) / "snapshot.zip"


def _catalog(archive: zipfile.ZipFile) -> dict:
    metadata = json.loads(archive.comment)
    notes = []
    for item in archive.infolist():
        if item.is_dir() or PurePosixPath(item.filename).suffix.lower() not in {
            ".md", ".markdown",
        }:
            continue
        path = item.filename.split("/", 1)[1]
        markdown = archive.read(item).decode("utf-8-sig", errors="replace")
        heading = re.search(r"^#\s+(.+)$", markdown, re.MULTILINE)
        name = PurePosixPath(path)
        notes.append({
            "id": path,
            "title": heading.group(1).strip() if heading else name.stem,
            "folder": str(name.parent) if str(name.parent) != "." else "仓库根目录",
            "fileName": name.name,
            "fileSize": f"{item.file_size / 1024:.1f} KB",
            "updatedAt": metadata["syncedAt"][:10],
            "markdown": markdown,
        })
    notes.sort(key=lambda note: note["id"].casefold())
    return {"notes": notes, **metadata}


def list_notes() -> dict:
    path = snapshot_path()
    if not path.is_file():
        return {"notes": [], "syncedAt": None, "commit": None}
    with zipfile.ZipFile(path) as archive:
        return _catalog(archive)


def sync_notes() -> dict:
    if not _sync_lock.acquire(blocking=False):
        raise HTTPException(409, "文档正在同步，请稍后刷新")
    temporary: str | None = None
    try:
        path = snapshot_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        token = settings.github_token.strip()
        url = (
            "https://api.github.com/repos/R-EchoByte/note/zipball/HEAD"
            if token else ARCHIVE_URL
        )
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
            temporary = output.name
            with httpx.stream(
                "GET", url, headers=headers, follow_redirects=True, timeout=60,
                proxy=settings.github_proxy or None,
            ) as response:
                response.raise_for_status()
                for chunk in response.iter_bytes():
                    if output.tell() + len(chunk) > MAX_ARCHIVE:
                        raise ValueError("仓库压缩包超过 512 MB")
                    output.write(chunk)
        with zipfile.ZipFile(temporary, "a") as archive:
            items = archive.infolist()
            if not items or sum(item.file_size for item in items) > MAX_CONTENT:
                raise ValueError("仓库内容为空或超过 2 GB")
            root = items[0].filename.split("/", 1)[0]
            for item in items:
                parts = PurePosixPath(item.filename).parts
                if (
                    not parts or parts[0] != root or ".." in parts
                    or item.filename.startswith("/")
                ):
                    raise ValueError("仓库文件路径无效")
            commit = root.rsplit("-", 1)[-1]
            if not re.fullmatch(r"[0-9a-f]{7,40}", commit):
                raise ValueError("无法识别仓库版本")
            archive.comment = json.dumps({
                "syncedAt": datetime.now(UTC).isoformat(), "commit": commit,
            }).encode()
            result = _catalog(archive)
        os.replace(temporary, path)
        temporary = None
        return result
    except httpx.HTTPStatusError as error:
        if error.response.status_code in {401, 403, 404}:
            raise HTTPException(
                502,
                "无法读取笔记仓库：请配置具有该仓库 Contents 只读权限的 GITHUB_TOKEN",
            ) from error
        raise HTTPException(502, "GitHub 暂时无法访问，原有文档已保留") from error
    except (httpx.HTTPError, ValueError, zipfile.BadZipFile, OSError) as error:
        raise HTTPException(
            502, "同步 GitHub 笔记失败，原有文档已保留，请稍后重试",
        ) from error
    finally:
        if temporary is not None:
            Path(temporary).unlink(missing_ok=True)
        _sync_lock.release()


def read_asset(path: str) -> bytes:
    normalized = PurePosixPath(path)
    if normalized.is_absolute() or ".." in normalized.parts or "\\" in path:
        raise HTTPException(400, "附件路径无效")
    snapshot = snapshot_path()
    if not snapshot.is_file():
        raise HTTPException(404, "请先同步文档")
    with zipfile.ZipFile(snapshot) as archive:
        root = archive.infolist()[0].filename.split("/", 1)[0]
        try:
            return archive.read(f"{root}/{normalized}")
        except KeyError as error:
            raise HTTPException(404, "附件不存在") from error
