#!/usr/bin/env python3
"""Migrate the previous IoT store into native ThingsBoard entities and dashboards."""
from __future__ import annotations

import copy
import json
import os
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path("/opt/resohub-thingsboard")
PUBLIC_URL = "https://iot.resohub.top"
CONFIG_PATH = ROOT / "credentials.json"
SOURCE = ROOT / "legacy-iot.sqlite3"
HTTP = build_opener(ProxyHandler({}))


def request(method, path, payload=None, token=None, base="http://127.0.0.1:8086"):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Authorization"] = "Bearer " + token
    body = json.dumps(payload).encode() if payload is not None else None
    req = Request(base + path, data=body, headers=headers, method=method)
    try:
        with HTTP.open(req, timeout=20) as response:
            raw = response.read()
            if not raw:
                return None
            try:
                return json.loads(raw)
            except ValueError:
                return raw.decode()
    except HTTPError as exc:
        raise RuntimeError(f"ThingsBoard API returned HTTP {exc.code}") from None


def save(config):
    temporary = CONFIG_PATH.with_suffix(".pending")
    temporary.write_text(json.dumps(config, ensure_ascii=False, indent=2))
    temporary.chmod(0o600)
    os.replace(temporary, CONFIG_PATH)


def login(email, password):
    return request("POST", "/api/auth/login", {
        "username": email, "password": password,
    })["token"]


def flatten(payload):
    if not isinstance(payload, dict):
        return {}
    result = {k: v for k, v in payload.items()
              if k not in {"sensors", "actuators", "ack"} and v is not None}
    for group in ["sensors", "actuators"]:
        values = payload.get(group)
        if isinstance(values, dict):
            result.update({k: v for k, v in values.items() if v is not None})
    return result


def widget_default(token, fqn):
    descriptor = request("GET", "/api/widgetType?fqn=" + quote(fqn), token=token)
    config = descriptor["descriptor"]["defaultConfig"]
    return json.loads(config) if isinstance(config, str) else copy.deepcopy(config)


def dashboard_config(token, project, devices):
    widgets, positions, aliases = {}, {}, {}
    card = widget_default(token, "system.cards.simple_card")
    chart = widget_default(token, "system.charts.basic_timeseries")
    table = widget_default(token, "system.cards.entities_table")
    all_alias = str(uuid.uuid4())
    aliases[all_alias] = {
        "id": all_alias, "alias": "项目设备",
        "filter": {"type": "entityList", "entityType": "DEVICE",
                   "entityList": [d["native_id"] for d in devices],
                   "resolveMultiple": True},
    }

    def data_key(name, label, color, key_type="timeseries"):
        return {"name": name, "label": label, "color": color, "type": key_type,
                "settings": {}, "aggregationType": "NONE"}

    def add(default, fqn, widget_type, title, alias, keys, col, row, width, height):
        identifier = str(uuid.uuid4())
        config = copy.deepcopy(default)
        # Replace the native library's demonstration function sources entirely.
        config["datasources"] = [{
            "type": "entity", "entityAliasId": alias, "dataKeys": keys,
        }]
        config.update(title=title, showTitle=True, backgroundColor="#ffffff",
                      color="rgba(0,0,0,0.87)", dropShadow=True,
                      enableFullscreen=True, showLegend=widget_type == "timeseries")
        widgets[identifier] = {"id": identifier, "type": widget_type,
                               "typeFullFqn": fqn, "sizeX": width,
                               "sizeY": height, "config": config}
        positions[identifier] = {"sizeX": width, "sizeY": height,
                                 "row": row, "col": col}

    keys = [data_key("name", "设备", "#607d8b", "entityField"),
            data_key("temperature", "温度（°C）", "#2196f3"),
            data_key("humidity", "湿度（%）", "#26a69a"),
            data_key("relay", "执行器状态", "#ff9800")]
    table.setdefault("settings", {}).update(
        entitiesTitle="设备与最新状态", displayEntityName=True,
        displayEntityLabel=True, defaultPageSize=10,
    )
    add(table, "system.cards.entities_table", "latest", "项目设备实时数据",
        all_alias, keys, 0, 0, 24, 6)
    row = 6
    for device in devices:
        alias = str(uuid.uuid4())
        aliases[alias] = {
            "id": alias, "alias": device["name"],
            "filter": {"type": "entityList", "entityType": "DEVICE",
                       "entityList": [device["native_id"]], "resolveMultiple": False},
        }
        for index, (name, label, unit, color) in enumerate([
            ("temperature", "温度", "°C", "#2196f3"),
            ("humidity", "湿度", "%", "#26a69a"),
            ("relay", "执行器上报状态", "", "#ff9800"),
        ]):
            key = data_key(name, label, color)
            key.update(units=unit, decimals=1 if unit else 0)
            add(card, "system.cards.simple_card", "latest",
                device["name"] + " · " + label, alias, [key], index * 8, row, 8, 4)
        add(chart, "system.charts.basic_timeseries", "timeseries",
            device["name"] + " · 温湿度历史", alias,
            [data_key("temperature", "温度", "#2196f3"),
             data_key("humidity", "湿度", "#26a69a")], 0, row + 4, 24, 7)
        row += 11
    return {
        "widgets": widgets, "entityAliases": aliases, "filters": {},
        "states": {"default": {
            "name": project["name"], "root": True,
            "layouts": {"main": {"widgets": positions, "gridSettings": {
                "columns": 24, "margin": 10, "outerMargin": True,
                "backgroundColor": "#f5f5f5", "layoutType": "default",
                "autoFillHeight": False, "mobileAutoFillHeight": False,
                "mobileRowHeight": 70,
            }}},
        }},
        "timewindow": {"selectedTab": 0,
                       "realtime": {"interval": 1000, "timewindowMs": 86400000},
                       "aggregation": {"type": "NONE", "limit": 1000}},
        "settings": {"stateControllerId": "entity", "showTitle": True,
                     "toolbarAlwaysOpen": True, "showDashboardTimewindow": True,
                     "showDashboardsSelect": False, "showEntitiesSelect": False,
                     "showDashboardExport": False, "showFilters": False},
    }


def migrate():
    config = json.loads(CONFIG_PATH.read_text())
    config.setdefault("projects", {})
    config.setdefault("devices", {})
    database = sqlite3.connect(SOURCE)
    database.row_factory = sqlite3.Row
    projects = [dict(row) for row in database.execute("SELECT * FROM iot_projects")]
    summaries = []
    for project in projects:
        user = config["users"][project["owner"]]
        token = login(user["email"], user["password"])
        project_state = config["projects"].setdefault(project["id"], {})
        devices = [dict(row) for row in database.execute(
            "SELECT * FROM iot_devices WHERE project_id=?", (project["id"],)
        )]
        for device in devices:
            state = config["devices"].get(device["id"])
            if state is None:
                profile = request("GET", "/api/deviceProfileInfo/default", token=token)
                entity = request("POST", "/api/device", {
                    "name": (project["name"] + " / " + device["name"]
                             + " · " + device["id"][:6]),
                    "label": device["name"], "deviceProfileId": profile["id"],
                    "additionalInfo": {"description": device["description"]},
                }, token)
                identifier = entity["id"]["id"]
                credentials = request(
                    "GET", "/api/device/" + identifier + "/credentials", token=token
                )
                state = {
                    "native_id": identifier,
                    "access_token": credentials["credentialsId"],
                    "mqtt_username": device["mqtt_username"], "name": device["name"],
                }
                config["devices"][device["id"]] = state
                save(config)
                records = database.execute(
                    "SELECT received_at,payload FROM iot_telemetry "
                    "WHERE device_id=? ORDER BY id",
                    (device["id"],),
                ).fetchall()
                for record in records:
                    values = flatten(json.loads(record["payload"]))
                    if values:
                        timestamp = datetime.fromisoformat(record["received_at"])
                        request(
                            "POST", "/api/v1/" + state["access_token"] + "/telemetry",
                            {"ts": int(timestamp.timestamp() * 1000), "values": values},
                        )
            device.update(state)
            request("POST", "/api/customer/public/device/" + state["native_id"],
                    token=token)
        configuration = dashboard_config(token, project, devices)
        body = {"title": project["name"], "configuration": configuration}
        if project_state.get("dashboard_id"):
            body["id"] = {"entityType": "DASHBOARD",
                          "id": project_state["dashboard_id"]}
        dashboard = request("POST", "/api/dashboard", body, token)
        dashboard_id = dashboard["id"]["id"]
        project_state["dashboard_id"] = dashboard_id
        save(config)
        public = request("POST", "/api/customer/public/dashboard/" + dashboard_id,
                         token=token)
        customer = next(item for item in public["assignedCustomers"]
                        if item.get("public"))
        public_id = customer["customerId"]["id"]
        share_url = f"{PUBLIC_URL}/dashboard/{dashboard_id}?publicId={public_id}"
        project_state.update(
            name=project["name"], owner=project["owner"],
            public_url=share_url,
        )
        save(config)
        summaries.append({"project": project["name"], "devices": len(devices),
                          "share_url": project_state["public_url"]})
    database.close()
    print(json.dumps(summaries, ensure_ascii=False))


if __name__ == "__main__":
    migrate()
