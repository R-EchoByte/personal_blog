from __future__ import annotations

import hashlib
import json
import mimetypes
import re
from datetime import UTC, datetime
from functools import wraps
from pathlib import Path
from threading import RLock
from typing import Any, Literal
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from app.core.settings import settings
from app.core.storage import (
    get_metadata_dir,
    get_resource_metadata_file,
    get_script_upload_dir,
    get_tool_upload_dir,
)
from app.schemas.admin import PublishedResource, ResourceKind
from app.schemas.software import ResourceUpdateRequest, SoftwareMetadata
from app.services.admin_auth_service import CurrentAccount

SAFE_FILE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
SCRIPT_EXTENSIONS = {".sh"}
TOOL_EXTENSIONS = {
    ".zip",
    ".exe",
    ".msi",
    ".tar",
    ".gz",
    ".tgz",
    ".bz2",
    ".7z",
    ".appimage",
    ".deb",
    ".rpm",
    ".dmg",
    ".pkg",
    ".xz",
    ".zst",
}
TEXT_LIMITS = {"name": 80, "summary": 160, "category": 20, "note": 400}
FIELD_LABELS = {"name": "资源名称", "summary": "摘要", "category": "分类"}
APP_FIELDS = {
    "name", "summary", "category", "tags", "developer", "homepage_url",
    "license", "description", "icon_url", "screenshots", "featured",
}
_metadata_lock = RLock()


def _metadata_transaction(action):
    @wraps(action)
    def wrapped(*args, **kwargs):
        with _metadata_lock:
            return action(*args, **kwargs)
    return wrapped


def _now() -> datetime:
    return datetime.now(UTC)


def _resource_dirs() -> dict[ResourceKind, Path]:
    return {"script": get_script_upload_dir(), "tool": get_tool_upload_dir()}


def _ensure_storage() -> None:
    get_metadata_dir().mkdir(parents=True, exist_ok=True)
    for directory in _resource_dirs().values():
        directory.mkdir(parents=True, exist_ok=True)


@_metadata_transaction
def _read_metadata() -> list[dict[str, Any]]:
    _ensure_storage()
    metadata_file = get_resource_metadata_file()
    if not metadata_file.is_file():
        metadata_file.write_text("[]", encoding="utf-8")
        return []
    return json.loads(metadata_file.read_text(encoding="utf-8"))


def _write_metadata(items: list[dict[str, Any]]) -> None:
    metadata_file = get_resource_metadata_file()
    temporary = metadata_file.with_name(f".{metadata_file.name}.{uuid4().hex}.tmp")
    try:
        temporary.write_text(
            json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        temporary.replace(metadata_file)
    finally:
        temporary.unlink(missing_ok=True)


def _normalize_file_name(file_name: str) -> str:
    normalized = Path(file_name).name.strip()
    if not normalized or not SAFE_FILE_NAME.fullmatch(normalized):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="文件名不合法，请使用英文、数字、点、横线或下划线",
        )
    return normalized


def _build_public_paths(kind: ResourceKind, file_name: str) -> tuple[str, str | None]:
    if kind == "script":
        return f"/downloads/scripts/{file_name}", f"/{file_name}"
    return f"/downloads/tools/{file_name}", None


def _validate_extension(kind: ResourceKind, file_name: str) -> None:
    suffixes = Path(file_name).suffixes
    has_tar_gz = suffixes[-2:] == [".tar", ".gz"]
    extension = (
        "".join(suffixes[-2:])
        if has_tar_gz
        else (suffixes[-1] if suffixes else "")
    )
    allowed_extensions = SCRIPT_EXTENSIONS if kind == "script" else TOOL_EXTENSIONS
    if extension.lower() not in allowed_extensions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"不支持的文件类型: {extension or '无扩展名'}",
        )


def _to_resource(item: dict[str, Any]) -> PublishedResource:
    root_url = item.get("root_url")
    public_site_url = settings.public_site_url.rstrip("/")
    wget_command = f"wget {public_site_url}{root_url}" if root_url else None
    return PublishedResource(
        id=item["id"],
        name=item["name"],
        summary=item["summary"],
        category=item["category"],
        platforms=item["platforms"],
        tags=item["tags"],
        note=item["note"],
        file_name=item["file_name"],
        content_type=item["content_type"],
        file_size=item["file_size"],
        kind=item["kind"],
        download_url=item["download_url"],
        root_url=root_url,
        wget_command=wget_command,
        owner_username=item.get("owner_username", "admin"),
        created_at=datetime.fromisoformat(item["created_at"]),
        **SoftwareMetadata.model_validate({
            key: item[key] for key in SoftwareMetadata.model_fields if key in item
        } | {"software_id": item.get("software_id") or item["id"]}).model_dump(),
        sha256=item.get("sha256", ""),
        updated_at=datetime.fromisoformat(item.get("updated_at") or item["created_at"]),
    )


def list_resources(viewer: CurrentAccount | None = None) -> list[PublishedResource]:
    resource_items = _read_metadata()
    if viewer is not None and not viewer.can_view_all_resources:
        resource_items = [
            item
            for item in resource_items
            if item.get("owner_username", "admin") == viewer.username
        ]
    items = [_to_resource(item) for item in resource_items]
    return sorted(items, key=lambda item: item.created_at, reverse=True)


def count_resources_by_owner() -> dict[str, int]:
    counts: dict[str, int] = {}
    for item in _read_metadata():
        owner = str(item.get("owner_username", "admin"))
        counts[owner] = counts.get(owner, 0) + 1
    return counts


def count_resources_owned_by(username: str) -> int:
    return count_resources_by_owner().get(username, 0)


@_metadata_transaction
def reassign_resource_owner(*, old_username: str, new_username: str) -> int:
    if old_username == new_username:
        return 0

    items = _read_metadata()
    updated_count = 0
    for item in items:
        if item.get("owner_username", "admin") != old_username:
            continue
        item["owner_username"] = new_username
        updated_count += 1

    if updated_count:
        _write_metadata(items)
    return updated_count


def _clean_text(value: str, field_name: str) -> str:
    cleaned = " ".join(value.strip().split())
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{FIELD_LABELS[field_name]}不能为空",
        )
    if len(cleaned) > TEXT_LIMITS[field_name]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"{FIELD_LABELS[field_name]}长度不能超过 "
                f"{TEXT_LIMITS[field_name]} 个字符"
            ),
        )
    return cleaned


def _clean_list(value: list[str], fallback: list[str], *, limit: int) -> list[str]:
    cleaned_items: list[str] = []
    for item in value:
        normalized = " ".join(item.strip().split())
        if not normalized or normalized in cleaned_items:
            continue
        cleaned_items.append(normalized)
    if not cleaned_items:
        return fallback
    return cleaned_items[:limit]


@_metadata_transaction
def save_uploaded_resource(
    *,
    owner: CurrentAccount,
    file: UploadFile,
    kind: ResourceKind,
    name: str,
    summary: str,
    category: str,
    platforms: list[str],
    tags: list[str],
    note: str,
    metadata: SoftwareMetadata | None = None,
) -> PublishedResource:
    _ensure_storage()
    metadata = metadata or SoftwareMetadata()
    items = _read_metadata()
    group = [item for item in items if (item.get("software_id") or item["id"]) == metadata.software_id]
    if metadata.software_id and not group:
        raise HTTPException(status_code=404, detail="要添加版本的软件不存在")
    if any(item.get("owner_username", "admin") != owner.username for item in group) and not owner.can_view_all_resources:
        raise HTTPException(status_code=403, detail="无权为其他账号的软件添加版本")
    file_name = _normalize_file_name(file.filename or "")
    _validate_extension(kind, file_name)
    target_path = _resource_dirs()[kind] / file_name
    if target_path.exists():
        raise HTTPException(status_code=409, detail="同名文件已存在，请更换文件名")
    download_url, root_url = _build_public_paths(kind, file_name)
    now = _now().isoformat()
    item = {
        **metadata.model_dump(),
        "id": uuid4().hex,
        "name": _clean_text(name, "name"),
        "summary": _clean_text(summary, "summary"),
        "category": _clean_text(category, "category"),
        "platforms": _clean_list(platforms, ["Web"], limit=4),
        "tags": _clean_list(tags, ["下载"], limit=6),
        "note": note.strip()[: TEXT_LIMITS["note"]],
        "file_name": file_name,
        "content_type": file.content_type or mimetypes.guess_type(file_name)[0] or "application/octet-stream",
        "kind": kind,
        "download_url": download_url,
        "root_url": root_url,
        "owner_username": group[0].get("owner_username", "admin") if group else owner.username,
        "created_at": now,
        "updated_at": now,
    }
    item["software_id"] = metadata.software_id or item["id"]
    if group:
        for key in APP_FIELDS:
            item[key] = group[0].get(key, item.get(key))
    digest = hashlib.sha256()
    size = 0
    output = target_path.open("xb")
    try:
        with output:
            while chunk := file.file.read(1024 * 1024):
                output.write(chunk)
                digest.update(chunk)
                size += len(chunk)
        if not size:
            raise HTTPException(status_code=400, detail="上传文件不能为空")
        item.update(file_size=size, sha256=digest.hexdigest())
        items.append(item)
        _write_metadata(items)
    except Exception:
        target_path.unlink(missing_ok=True)
        raise
    return _to_resource(item)


@_metadata_transaction
def update_resource(resource_id: str, actor: CurrentAccount, payload: ResourceUpdateRequest) -> PublishedResource:
    items = _read_metadata()
    selected = next((item for item in items if item["id"] == resource_id), None)
    if selected is None:
        raise HTTPException(status_code=404, detail="资源不存在")
    group_id = selected.get("software_id") or selected["id"]
    group = [item for item in items if (item.get("software_id") or item["id"]) == group_id]
    if any(item.get("owner_username", "admin") != actor.username for item in group) and not actor.can_view_all_resources:
        raise HTTPException(status_code=403, detail="无权修改其他账号的软件")
    changes = payload.model_dump(exclude_unset=True)
    if "software_id" in changes and changes.pop("software_id") != group_id:
        raise HTTPException(status_code=400, detail="不能修改已有软件的分组")
    for key in ("name", "summary", "category"):
        if key in changes:
            changes[key] = _clean_text(changes[key], key)
    if "platforms" in changes:
        changes["platforms"] = _clean_list(changes["platforms"], ["Web"], limit=4)
    if "tags" in changes:
        changes["tags"] = _clean_list(changes["tags"], ["下载"], limit=6)
    now = _now().isoformat()
    for item in group:
        item.update({key: value for key, value in changes.items() if key in APP_FIELDS or item is selected})
        item["updated_at"] = now
    _write_metadata(items)
    return _to_resource(selected)


@_metadata_transaction
def delete_resource(resource_id: str, actor: CurrentAccount) -> None:
    items = _read_metadata()
    retained_items: list[dict[str, Any]] = []
    deleted_item: dict[str, Any] | None = None
    for item in items:
        if item["id"] == resource_id:
            deleted_item = item
            continue
        retained_items.append(item)

    if deleted_item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="资源不存在",
        )
    if (
        not actor.can_view_all_resources
        and deleted_item.get("owner_username", "admin") != actor.username
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权删除其他账号上传的资源",
        )

    file_path = _resource_dirs()[deleted_item["kind"]] / deleted_item["file_name"]
    if file_path.exists():
        file_path.unlink()
    _write_metadata(retained_items)


def resolve_public_file(kind: Literal["scripts", "tools"], file_name: str) -> Path:
    normalized_file_name = _normalize_file_name(file_name)
    directory = (
        get_script_upload_dir() if kind == "scripts" else get_tool_upload_dir()
    )
    file_path = (directory / normalized_file_name).resolve()
    if not file_path.is_file() or directory.resolve() not in file_path.parents:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在",
        )
    return file_path


def resolve_root_script(script_name: str) -> Path | None:
    if not script_name.endswith(".sh"):
        return None
    normalized_script_name = _normalize_file_name(script_name)
    file_path = (get_script_upload_dir() / normalized_script_name).resolve()
    script_dir = get_script_upload_dir().resolve()
    if not file_path.is_file() or script_dir not in file_path.parents:
        return None
    return file_path
