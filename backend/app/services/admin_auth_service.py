from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import cast

from fastapi import HTTPException, status

from app.core.settings import settings
from app.schemas.admin import AccountRole, AdminAccountSummary

from .admin_account_store import (
    find_managed_account,
    managed_account_to_current,
    managed_accounts,
    read_account_store,
    resolve_account,
    system_account,
    system_account_override,
    write_account_store,
)
from .admin_auth_models import AdminToken, CurrentAccount
from .admin_auth_security import (
    generate_token,
    hash_password,
    parse_token,
    verify_password,
)
from .admin_auth_support import (
    ensure_username_available,
    ensure_valid_managed_role,
    ensure_valid_managed_role_update,
    reject_system_account_mutation,
    require_account_management_access,
    require_mutable_account,
    update_system_account_record,
    verify_system_password,
)


def authenticate_admin(username: str, password: str) -> AdminToken:
    system_override = system_account_override()
    system_username = (
        system_override["username"] if system_override else settings.admin_username
    )
    if username == system_username and verify_system_password(
        password,
        system_override,
    ):
        account = CurrentAccount(username=system_username, role="system")
    else:
        managed_account = find_managed_account(username)
        if managed_account and verify_password(
            password, managed_account["password_hash"]
        ):
            account = managed_account_to_current(managed_account)
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="账号或密码错误",
            )

    expires_at = datetime.now(UTC) + timedelta(hours=settings.admin_token_ttl_hours)
    token = generate_token(account.username, account.role, expires_at)
    return AdminToken(token=token, expires_at=expires_at, role=account.role)


def verify_admin_token(token: str) -> CurrentAccount:
    username, role, _expires_at = parse_token(token)
    account = resolve_account(username)
    if account is None or account.role != role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="登录状态已失效",
        )
    return account


def list_admin_accounts(current_account: CurrentAccount) -> list[AdminAccountSummary]:
    from app.services.resource_service import count_resources_by_owner

    resource_counts = count_resources_by_owner()
    system_admin_account = system_account()
    if not current_account.can_manage_accounts:
        return [
            AdminAccountSummary(
                username=current_account.username,
                role=current_account.role,
                is_current=True,
                resource_count=resource_counts.get(current_account.username, 0),
            )
        ]

    managed_account_summaries = [
        AdminAccountSummary(
            username=item["username"],
            role=item["role"],
            is_current=item["username"] == current_account.username,
            resource_count=resource_counts.get(item["username"], 0),
        )
        for item in managed_accounts()
    ]
    system_admin = AdminAccountSummary(
        username=system_admin_account.username,
        role="system",
        is_current=system_admin_account.username == current_account.username,
        resource_count=resource_counts.get(system_admin_account.username, 0),
    )
    return [system_admin, *managed_account_summaries]


def create_managed_account(
    *,
    actor: CurrentAccount,
    username: str,
    password: str,
    role: AccountRole,
) -> AdminAccountSummary:
    require_account_management_access(actor, "当前账号无权新增账号")
    ensure_valid_managed_role(role)
    ensure_username_available(username, "账号已存在")

    store = read_account_store()
    store["accounts"].append(
        {
            "username": username,
            "password_hash": hash_password(password),
            "role": role,
        }
    )
    write_account_store(store)
    return AdminAccountSummary(
        username=username,
        role=role,
        is_current=False,
        resource_count=0,
    )


def update_managed_account(
    *,
    actor: CurrentAccount,
    username: str,
    new_username: str | None,
    new_password: str | None,
    new_role: AccountRole | None,
) -> AdminAccountSummary:
    require_account_management_access(actor, "当前账号无权管理其他账号")
    if username == actor.username:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="当前登录账号请在当前账号表单中修改",
        )
    if username == system_account().username:
        return _update_system_account(
            actor=actor,
            username=username,
            new_username=new_username,
            new_password=new_password,
            new_role=new_role,
        )

    store = read_account_store()
    target_item = next(
        (item for item in store["accounts"] if item["username"] == username),
        None,
    )
    if target_item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="账号不存在",
        )

    previous_username = target_item["username"]
    if new_username is not None and new_username != username:
        ensure_username_available(new_username, "新账号已存在")
        target_item["username"] = new_username

    if new_role is not None:
        ensure_valid_managed_role_update(new_role)
        target_item["role"] = new_role

    if new_password is not None:
        target_item["password_hash"] = hash_password(new_password)

    if new_username is None and new_role is None and new_password is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="至少提供一个修改项",
        )

    write_account_store(store)
    if target_item["username"] != previous_username:
        from app.services.resource_service import reassign_resource_owner

        reassign_resource_owner(
            old_username=previous_username,
            new_username=target_item["username"],
        )
    return AdminAccountSummary(
        username=target_item["username"],
        role=cast(AccountRole, target_item["role"]),
        is_current=target_item["username"] == actor.username,
        resource_count=0,
    )


def delete_managed_account(*, actor: CurrentAccount, username: str) -> None:
    require_account_management_access(actor, "当前账号无权删除账号")
    reject_system_account_mutation(username, "系统管理员账号不能删除")
    if username == actor.username:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="不能删除当前登录账号",
        )

    from app.services.resource_service import count_resources_owned_by

    resource_count = count_resources_owned_by(username)
    if resource_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"该账号仍有 {resource_count} 个资源，请先清空资源后再删除账号",
        )

    store = read_account_store()
    retained_accounts = [
        item for item in store["accounts"] if item["username"] != username
    ]
    if len(retained_accounts) == len(store["accounts"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="账号不存在",
        )

    store["accounts"] = retained_accounts
    write_account_store(store)


def update_admin_credentials(
    *,
    current_account: CurrentAccount,
    current_password: str,
    new_username: str,
    new_password: str,
) -> CurrentAccount:
    require_mutable_account(current_account)

    store = read_account_store()
    managed_account = find_managed_account(current_account.username)
    is_valid = managed_account is not None and verify_password(
        current_password, managed_account["password_hash"]
    )
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="当前密码不正确",
        )

    if new_username != current_account.username:
        ensure_username_available(new_username, "新账号已存在")

    updated = False
    previous_username = current_account.username
    for item in store["accounts"]:
        if item["username"] == current_account.username:
            item["username"] = new_username
            item["password_hash"] = hash_password(new_password)
            updated = True
            break

    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="当前账号不存在",
        )

    write_account_store(store)
    if new_username != previous_username:
        from app.services.resource_service import reassign_resource_owner

        reassign_resource_owner(
            old_username=previous_username,
            new_username=new_username,
        )
    return CurrentAccount(username=new_username, role=current_account.role)


def _update_system_account(
    *,
    actor: CurrentAccount,
    username: str,
    new_username: str | None,
    new_password: str | None,
    new_role: AccountRole | None,
) -> AdminAccountSummary:
    store = read_account_store()
    previous_username = system_account().username
    updated_record, summary = update_system_account_record(
        actor=actor,
        username=username,
        new_username=new_username,
        new_password=new_password,
        new_role=new_role,
        existing_password_hash=(
            store["system"]["password_hash"] if store["system"] is not None else None
        ),
    )
    store["system"] = updated_record
    write_account_store(store)
    if updated_record["username"] != previous_username:
        from app.services.resource_service import reassign_resource_owner

        reassign_resource_owner(
            old_username=previous_username,
            new_username=updated_record["username"],
        )
    return summary
