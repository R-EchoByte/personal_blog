#!/usr/bin/env python3
"""Keep existing device MQTT credentials/topics working with native dashboards."""
import json
import re
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path("/opt/resohub-thingsboard")
BASE = "http://127.0.0.1:18083/api/v5"
HTTP = build_opener(ProxyHandler({}))


def api(method, path, payload=None, token=None, allow_missing=False):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(
        BASE + path, method=method, headers=headers,
        data=json.dumps(payload).encode() if payload is not None else None,
    )
    try:
        with HTTP.open(request, timeout=20) as response:
            body = response.read()
            return json.loads(body) if body else None
    except HTTPError as exc:
        if allow_missing and exc.code == 404:
            return None
        raise RuntimeError(f"EMQX API returned HTTP {exc.code}") from None


def upsert(collection, identifier, body, token):
    path = "/" + collection + "/" + quote(identifier, safe="")
    existing = api("GET", path, token=token, allow_missing=True)
    if existing is None:
        return api("POST", "/" + collection, body, token)
    update = dict(body)
    readonly = ("name", "type") if collection in {"connectors", "actions"} else ("id",)
    for key in readonly:
        update.pop(key, None)
    return api("PUT", path, update, token)


def configure():
    config = json.loads((ROOT / "credentials.json").read_text())
    emqx = json.loads(Path("/opt/resohub-iot/credentials.json").read_text())
    token = api("POST", "/login", {
        "username": "admin", "password": emqx["dashboard_password"],
    })["token"]
    connector_name = "resohub_thingsboard"
    upsert("connectors", "http:" + connector_name, {
        "type": "http", "name": connector_name, "enable": True,
        "url": "http://thingsboard:8080", "connect_timeout": "15s",
        "pool_size": 2, "enable_pipelining": 1,
        "headers": {"content-type": "application/json"},
    }, token)
    rules = []
    for legacy_id, device in config.get("devices", {}).items():
        username = device["mqtt_username"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+", username):
            raise ValueError("Invalid legacy MQTT username")
        action_name = "tb_" + legacy_id
        upsert("actions", "http:" + action_name, {
            "type": "http", "name": action_name, "connector": connector_name,
            "enable": True,
            "parameters": {
                "method": "post", "body": "${payload}",
                "path": "/api/v1/" + quote(device["access_token"], safe="")
                + "/telemetry", "headers": {"content-type": "application/json"},
            },
            "resource_opts": {"query_mode": "async", "worker_pool_size": 2,
                              "request_ttl": "30s", "max_buffer_bytes": "16MB"},
        }, token)
        # Retain the original JSON groups as well as convenient scalar keys.
        sql = "SELECT nth(1, jq('. + (.sensors // {}) + (.actuators // {})', "
        sql += 'payload)) AS payload FROM "iot/' + username + '/telemetry"'
        rule_id = "tb_" + legacy_id
        upsert("rules", rule_id, {
            "id": rule_id, "name": "ThingsBoard · " + device["name"],
            "description": "Forward existing device telemetry to its native entity",
            "sql": sql, "enable": True, "actions": ["http:" + action_name],
        }, token)
        rules.append(rule_id)
    print(json.dumps({"connector": connector_name, "rules": rules}))


if __name__ == "__main__":
    configure()
