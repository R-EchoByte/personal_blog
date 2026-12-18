from __future__ import annotations

import hashlib
import hmac
import threading
import time
from pathlib import Path
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field, SecretStr, StrictBool, ValidationError

from app.core.settings import settings

router = APIRouter(prefix="/iot-control", tags=["iot-control"])
_client = httpx.Client(timeout=8, trust_env=False)
_token_lock = threading.Lock()
_tokens: dict[tuple[str, str, str], tuple[float, str]] = {}


class DeviceGrant(BaseModel):
    id: UUID
    label: str
    kind: Literal["sensor", "relay"]
    keys: list[Literal["temperature", "humidity", "relay"]] = Field(
        min_length=1, max_length=3
    )


class ShareGrant(BaseModel):
    token_sha256: str
    enabled: bool = True
    title: str
    username: str
    password: SecretStr
    devices: list[DeviceGrant] = Field(min_length=1, max_length=20)


class ShareConfig(BaseModel):
    native_base_url: str
    shares: list[ShareGrant]


class RelayRequest(BaseModel):
    enabled: StrictBool


def authorize(authorization: str = Header(default="")) -> tuple[str, ShareGrant]:
    prefix, _, token = authorization.partition(" ")
    if prefix.lower() != "bearer" or not 32 <= len(token) <= 200:
        raise HTTPException(401, "链接无效或已撤销")
    try:
        config = ShareConfig.model_validate_json(
            Path(settings.iot_control_shares_file).read_text(encoding="utf-8")
        )
    except (OSError, ValidationError):
        raise HTTPException(503, "专属控制服务暂不可用") from None
    digest = hashlib.sha256(token.encode()).hexdigest()
    for grant in config.shares:
        if hmac.compare_digest(digest, grant.token_sha256) and grant.enabled:
            return config.native_base_url.rstrip("/"), grant
    raise HTTPException(401, "链接无效或已撤销")


def native_request(method: str, base: str, path: str, **kwargs):
    try:
        response = _client.request(method, base + path, **kwargs)
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "设备平台暂不可用，请稍后重试") from None


def native_headers(base: str, grant: ShareGrant) -> dict[str, str]:
    password = grant.password.get_secret_value()
    key = (base, grant.username, hashlib.sha256(password.encode()).hexdigest())
    with _token_lock:
        cached = _tokens.get(key)
        if cached and cached[0] > time.monotonic():
            token = cached[1]
        else:
            login = native_request("POST", base, "/api/auth/login", json={
                "username": grant.username, "password": password,
            })
            token = login["token"]
            _tokens[key] = (time.monotonic() + 300, token)
    return {"X-Authorization": "Bearer " + token}


def latest(base: str, headers: dict, device: DeviceGrant) -> dict:
    return native_request(
        "GET", base,
        f"/api/plugins/telemetry/DEVICE/{device.id}/values/timeseries",
        headers=headers, params={"keys": ",".join(device.keys)},
    )


@router.get("/project")
def project(response: Response, access=Depends(authorize)):
    response.headers["Cache-Control"] = "no-store"
    base, grant = access
    headers = native_headers(base, grant)
    now = int(time.time() * 1000)
    devices = []
    for device in grant.devices:
        data = latest(base, headers, device)
        history = {}
        if device.kind == "sensor":
            history = native_request(
                "GET", base,
                f"/api/plugins/telemetry/DEVICE/{device.id}/values/timeseries",
                headers=headers, params={"keys": ",".join(device.keys),
                                        "startTs": now - 86400000, "endTs": now,
                                        "limit": 100, "agg": "NONE"},
            )
        devices.append({
            "id": str(device.id), "label": device.label, "kind": device.kind,
            "telemetry": {key: (data.get(key) or [{"value": None, "ts": None}])[0]
                          for key in device.keys},
            "history": {key: sorted(history.get(key, []), key=lambda v: v["ts"])
                        for key in device.keys if device.kind == "sensor"},
        })
    return {"title": grant.title, "devices": devices}


@router.post("/devices/{device_id}/relay")
def set_relay(device_id: UUID, body: RelayRequest, response: Response,
              access=Depends(authorize)):
    response.headers["Cache-Control"] = "no-store"
    base, grant = access
    device = next((d for d in grant.devices if d.id == device_id), None)
    if device is None or device.kind != "relay":
        raise HTTPException(404, "此链接未授权操作该设备")
    headers = native_headers(base, grant)
    result = native_request(
        "POST", base, f"/api/rpc/twoway/{device.id}", headers=headers,
        json={"method": "setState", "params": body.enabled, "timeout": 5000},
    )
    if result is not body.enabled:
        raise HTTPException(502, "未收到设备执行确认，请检查设备状态")
    return {"requested": body.enabled, "confirmed": True,
            "state": result, "timestamp": None}


