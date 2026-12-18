#!/usr/bin/env python3
"""Explicitly simulated relay using the native ThingsBoard device RPC protocol."""
import json
import logging
import os
import signal
from pathlib import Path

import paho.mqtt.client as mqtt

ROOT = Path("/opt/resohub-thingsboard")
DEVICE_KEY = os.environ.get("HOME_RELAY_DEVICE_KEY", "demo_home_light_relay")
STATE_PATH = ROOT / os.environ.get("HOME_RELAY_STATE_FILE", "home-relay-state.json")


def run():
    config = json.loads((ROOT / "credentials.json").read_text())
    token = config["devices"][DEVICE_KEY]["access_token"]
    relay = json.loads(STATE_PATH.read_text()) if STATE_PATH.exists() else False
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,
                         client_id=DEVICE_KEY + "-simulator")
    client.username_pw_set(token)
    client.tls_set()

    def report():
        client.publish("v1/devices/me/telemetry", json.dumps({"relay": relay}), qos=1)

    def on_connect(_client, _userdata, _flags, reason, _properties):
        if reason.is_failure:
            logging.error("MQTT connection refused: %s", reason)
            return
        client.subscribe("v1/devices/me/rpc/request/+", qos=1)
        report()
        logging.info("Simulated relay connected; state=%s", relay)

    def on_message(_client, _userdata, message):
        nonlocal relay
        request_id = message.topic.rsplit("/", 1)[1]
        try:
            request = json.loads(message.payload)
            method = request.get("method")
            if method == "setState" and isinstance(request.get("params"), bool):
                relay = request["params"]
                pending = STATE_PATH.with_suffix(".pending")
                pending.write_text(json.dumps(relay))
                pending.replace(STATE_PATH)
                report()
                response = relay
                logging.info("Simulated relay executed setState=%s", relay)
            elif method == "getState":
                response = relay
            else:
                response = {"error": "Use getState or setState with boolean params"}
        except (ValueError, AttributeError):
            response = {"error": "Invalid RPC JSON object"}
        client.publish("v1/devices/me/rpc/response/" + request_id,
                       json.dumps(response), qos=1)

    client.on_connect = on_connect
    client.on_message = on_message
    signal.signal(signal.SIGTERM, lambda *_: client.disconnect())
    signal.signal(signal.SIGINT, lambda *_: client.disconnect())
    client.connect("iot.resohub.top", 8883, keepalive=60)
    client.loop_forever()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    run()
