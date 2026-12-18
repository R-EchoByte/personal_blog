from __future__ import annotations

import mimetypes
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response

from app.api.endpoints.admin import get_current_admin
from app.services.admin_auth_models import CurrentAccount
from app.services.note_sync_service import list_notes, read_asset, sync_notes

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("")
def notes(current_admin: CurrentAccount = Depends(get_current_admin)) -> dict:
    return list_notes()


@router.post("/sync")
def synchronize_notes(
    current_admin: CurrentAccount = Depends(get_current_admin),
) -> dict:
    if current_admin.role not in {"system", "admin"}:
        raise HTTPException(403, "仅管理员可以同步文档")
    return sync_notes()


@router.get("/asset")
def note_asset(
    path: str, current_admin: CurrentAccount = Depends(get_current_admin),
) -> Response:
    content = read_asset(path)
    filename = quote(path.rsplit('/', 1)[-1])
    return Response(
        content,
        media_type=mimetypes.guess_type(path)[0] or "application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{filename}",
            "X-Content-Type-Options": "nosniff",
        },
    )
