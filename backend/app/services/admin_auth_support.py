from __future__ import annotations

from fastapi import HTTPException, status

from app.core.settings import settings
from app.schemas.admin import AccountRole, AdminAccountSummary

from .admin_account_store import (
    MANAGED_ROLES,
    SystemAccountRecord,
    find_managed_account,
    system_account,
)
from .admin_auth_models import CurrentAccount
from .admin_auth_security import (
    hash_password,
    verify_password,
    verify_system_admin_password,
)


def require_account_management_access(
    actor: CurrentAccount,
    detail: str,
) -> None:
    if actor.can_manage_accounts:
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def require_mutable_account(current_account: CurrentAccount) -> None:
    if current_account.role != "system":
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="系统管理员账号需在服务器 .env 中维护，页面内不支持修改",
    )


def reject_system_account_mutation(username: str, detail: str) -> None:
    if username != system_account().username:
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def verify_system_password(
    password: str,
    system_override: SystemAccountRecord | None,
) -> bool:
    if system_override is not None:
        return verify_password(password, system_override["password_hash"])
    return verify_system_admin_password(password)


def ensure_valid_managed_role(role: AccountRole) -> None:
    if role in MANAGED_ROLES:
        return
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="只能创建普通管理员或普通用户",
    )


def ensure_valid_managed_role_update(role: AccountRole) -> None:
    if role in MANAGED_ROLES:
        return
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="只能调整为普通管理员或普通用户",
    )


def ensure_username_available(username: str, detail: str) -> None:
    if username != system_account().username and not find_managed_account(username):
        return
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def update_system_account_record(
    *,
    actor: CurrentAccount,
    username: str,
    new_username: str | None,
    new_password: str | None,
    new_role: AccountRole | None,
    existing_password_hash: str | None,
) -> tuple[SystemAccountRecord, AdminAccountSummary]:
    require_non_system_actor_for_system_account_update(actor)
    if new_role is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="系统管理员角色不可修改",
        )
    if new_username is None and new_password is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="至少提供一个修改项",
        )

    current_system_username = system_account().username
    target_username = (new_username or username).strip()
    if not target_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="系统管理员账号不能为空",
        )
    if target_username != current_system_username:
        ensure_username_available(target_username, "新账号已存在")

    password_hash = (
        hash_password(new_password)
        if new_password is not None
        else existing_password_hash
        or settings.admin_password_hash
        or hash_password(settings.admin_password)
    )
    updated_record: SystemAccountRecord = {
        "username": target_username,
        "password_hash": password_hash,
    }
    summary = AdminAccountSummary(
        username=target_username,
        role="system",
        is_current=target_username == actor.username,
        resource_count=0,
    )
    return updated_record, summary


def require_non_system_actor_for_system_account_update(actor: CurrentAccount) -> None:
    if actor.role != "system":
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="请使用普通管理员账号在账号列表中修改系统管理员",
    )
