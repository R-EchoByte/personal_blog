from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.api.endpoints import iot_control
from app.core.settings import settings
from app.main import create_app

SENSOR = "11111111-1111-4111-8111-111111111111"
RELAY = "22222222-2222-4222-8222-222222222222"
FOREIGN = "33333333-3333-4333-8333-333333333333"
TOKEN = "capability-grant-for-private-home-test"


class IoTControlApiTestCase(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.config_path = Path(self.directory.name) / "shares.json"
        self.config = {"native_base_url": "http://native", "shares": [{
            "token_sha256": hashlib.sha256(TOKEN.encode()).hexdigest(),
            "enabled": True, "title": "私有家居", "username": "customer-native",
            "password": "private-native-password", "devices": [
                {"id": SENSOR, "label": "传感器", "kind": "sensor",
                 "keys": ["temperature", "humidity"]},
                {"id": RELAY, "label": "灯控", "kind": "relay", "keys": ["relay"]},
            ],
        }]}
        self.save()
        self.requests = []
        self.rpc_reply = False
        self.transport = httpx.Client(transport=httpx.MockTransport(self.native))
        self.patches = [patch.object(settings, "iot_control_shares_file",
                                     str(self.config_path)),
                        patch.object(iot_control, "_client", self.transport),
                        patch.object(iot_control, "_tokens", {})]
        for item in self.patches:
            item.start()
        self.client = TestClient(create_app())
        self.headers = {"Authorization": "Bearer " + TOKEN}

    def tearDown(self):
        self.client.close()
        self.transport.close()
        for item in reversed(self.patches):
            item.stop()
        self.directory.cleanup()

    def save(self):
        self.config_path.write_text(json.dumps(self.config), encoding="utf-8")

    def native(self, request):
        self.requests.append(request)
        if request.url.path == "/api/auth/login":
            return httpx.Response(200, json={"token": "private-native-jwt"})
        if request.url.path.startswith("/api/rpc/twoway/"):
            self.assertEqual(json.loads(request.content), {
                "method": "setState", "params": False, "timeout": 5000,
            })
            return httpx.Response(200, json=self.rpc_reply)
        data = {"relay": [{"value": False, "ts": 1000}]} if RELAY in str(
            request.url
        ) else {"temperature": [{"value": 24.6, "ts": 1000}],
                "humidity": [{"value": 53.2, "ts": 1000}]}
        return httpx.Response(200, json=data)

    def test_missing_wrong_and_revoked_links_cannot_read_project(self):
        path = "/api/v1/iot-control/project"
        self.assertEqual(self.client.get(path).status_code, 401)
        self.assertEqual(self.client.get(path, headers={
            "Authorization": "Bearer " + "x" * 40,
        }).status_code, 401)
        allowed = self.client.get(path, headers=self.headers)
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.json()["devices"][0]["telemetry"]["temperature"]
                         ["value"], 24.6)
        for secret in ["private-native-password", "private-native-jwt", TOKEN]:
            self.assertNotIn(secret, allowed.text)
        self.config["shares"][0]["enabled"] = False
        self.save()
        count = len(self.requests)
        self.assertEqual(self.client.get(path, headers=self.headers).status_code, 401)
        self.assertEqual(len(self.requests), count)

    def test_foreign_device_and_sensor_cannot_receive_relay_commands(self):
        for device in [FOREIGN, SENSOR]:
            result = self.client.post(f"/api/v1/iot-control/devices/{device}/relay",
                                      headers=self.headers, json={"enabled": False})
            self.assertEqual(result.status_code, 404)
        self.assertEqual(self.requests, [])
        invalid = self.client.post(f"/api/v1/iot-control/devices/{RELAY}/relay",
                                   headers=self.headers, json={"enabled": "false"})
        self.assertEqual(invalid.status_code, 422)

    def test_false_device_reply_confirms_off_but_other_reply_does_not(self):
        path = f"/api/v1/iot-control/devices/{RELAY}/relay"
        result = self.client.post(path, headers=self.headers, json={"enabled": False})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["state"], False)
        self.assertTrue(result.json()["confirmed"])
        self.rpc_reply = {"accepted": True}
        unknown = self.client.post(path, headers=self.headers, json={"enabled": False})
        self.assertEqual(unknown.status_code, 502)
        self.rpc_reply = True
        mismatch = self.client.post(path, headers=self.headers, json={"enabled": False})
        self.assertEqual(mismatch.status_code, 502)

