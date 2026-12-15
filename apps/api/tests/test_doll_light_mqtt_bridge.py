"""Unit tests for the optional phone → ESP32 doll MQTT bridge.

Pure mapping tests: no broker, no paho, no network. The fake publisher records
what the bridge would emit so we can assert exact topics and payloads.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from types import SimpleNamespace

from app.doll_light.mqtt_bridge import (
    DollMqttBridge,
    DollMqttSettings,
    NullPublisher,
    bridge_settings_from_app_settings,
    brightness_payload,
    build_bridge,
    cmd_topic,
    dnd_payload,
    miss_payload,
    miss_topic,
    presence_payload,
    presence_topic,
    resolve_slot,
)


class RecordingPublisher:
    def __init__(self) -> None:
        self.published: list[tuple[str, str, int, bool]] = []

    def publish(
        self,
        topic: str,
        payload: str,
        *,
        qos: int = 1,
        retain: bool = False,
    ) -> None:
        self.published.append((topic, payload, qos, retain))


def enabled_bridge() -> tuple[DollMqttBridge, RecordingPublisher]:
    publisher = RecordingPublisher()
    settings = DollMqttSettings(enabled=True, pair_id="pair-abc", host="broker.local")
    return DollMqttBridge(settings, publisher), publisher


def test_resolve_slot_accepts_common_labels() -> None:
    assert resolve_slot("A") == "A"
    assert resolve_slot("b") == "B"
    assert resolve_slot("doll-a") == "A"
    assert resolve_slot("玩偶B") == "B"
    assert resolve_slot("  A  ") == "A"


def test_resolve_slot_rejects_missing_or_unknown() -> None:
    assert resolve_slot(None) is None
    assert resolve_slot("") is None
    assert resolve_slot("living room") is None
    assert resolve_slot("C") is None


def test_topic_layout_matches_firmware() -> None:
    assert presence_topic("pair-abc", "A") == "pet/pair-abc/A/presence"
    assert cmd_topic("pair-abc", "B") == "pet/pair-abc/B/cmd"
    assert miss_topic("pair-abc", "B") == "pet/pair-abc/B/miss"


def test_payloads_match_firmware_parsers() -> None:
    assert json.loads(presence_payload("presleep", 42)) == {"st": "presleep", "rev": 42}
    assert json.loads(dnd_payload(True)) == {"dnd": 1}
    assert json.loads(dnd_payload(False)) == {"dnd": 0}
    assert json.loads(miss_payload("miss-1")) == {"id": "miss-1", "lvl": 1}


def test_brightness_maps_percent_to_0_255() -> None:
    assert json.loads(brightness_payload(10)) == {"brightness": 26}  # 10% -> 25.5 ~ 26
    assert json.loads(brightness_payload(100)) == {"brightness": 255}
    # Out-of-range values are clamped, never emitted raw.
    assert json.loads(brightness_payload(0)) == {"brightness": 26}
    assert json.loads(brightness_payload(150)) == {"brightness": 255}


def test_state_publish_goes_to_own_slot_and_is_retained() -> None:
    bridge, publisher = enabled_bridge()
    bridge.publish_state(slot="A", state="out", rev=123)
    assert len(publisher.published) == 1
    topic, payload, qos, retain = publisher.published[0]
    assert topic == "pet/pair-abc/A/presence"
    assert json.loads(payload) == {"st": "out", "rev": 123}
    assert (qos, retain) == (1, True)


def test_state_publish_skipped_for_unknown_slot_or_event_state() -> None:
    bridge, publisher = enabled_bridge()
    bridge.publish_state(slot=None, state="home", rev=1)
    # miss/lost/idle/dnd are not true states and must never enter presence.
    bridge.publish_state(slot="B", state="miss", rev=2)
    bridge.publish_state(slot="B", state="lost", rev=3)
    assert publisher.published == []


def test_dnd_and_brightness_go_to_cmd_topic() -> None:
    bridge, publisher = enabled_bridge()
    bridge.publish_dnd(slot="B", enabled=True)
    bridge.publish_brightness(slot="B", brightness_percent=68)
    assert [t for t, _, _, _ in publisher.published] == [
        "pet/pair-abc/B/cmd",
        "pet/pair-abc/B/cmd",
    ]
    assert json.loads(publisher.published[0][1]) == {"dnd": 1}
    assert json.loads(publisher.published[1][1])["brightness"] == 173


def test_miss_goes_to_receiver_slot_not_sender() -> None:
    bridge, publisher = enabled_bridge()
    bridge.publish_miss(slot="B", miss_id="m-42")
    assert publisher.published[0][0] == "pet/pair-abc/B/miss"
    assert json.loads(publisher.published[0][1]) == {"id": "m-42", "lvl": 1}


def test_disabled_bridge_emits_nothing() -> None:
    publisher = RecordingPublisher()
    bridge = DollMqttBridge(
        DollMqttSettings(enabled=False, pair_id="pair-abc"), publisher
    )
    bridge.publish_state(slot="A", state="home", rev=1)
    bridge.publish_dnd(slot="A", enabled=True)
    bridge.publish_miss(slot="B", miss_id="m-1")
    assert publisher.published == []


def test_bridge_without_pair_id_is_disabled() -> None:
    publisher = RecordingPublisher()
    bridge = DollMqttBridge(DollMqttSettings(enabled=True, pair_id=""), publisher)
    assert bridge.enabled is False
    bridge.publish_state(slot="A", state="home", rev=1)
    assert publisher.published == []


def test_publish_error_is_swallowed() -> None:
    class BrokenPublisher:
        def publish(self, topic, payload, *, qos=1, retain=False):
            raise RuntimeError("broker down")

    bridge = DollMqttBridge(
        DollMqttSettings(enabled=True, pair_id="pair-abc"), BrokenPublisher()
    )
    # Must not raise: a hardware error never turns a committed REST write into 500.
    bridge.publish_state(slot="A", state="home", rev=1)


def test_rev_is_monotonic_uint32_since_2020() -> None:
    from app.doll_light.service import DollLightService

    now = datetime(2026, 12, 14, tzinfo=UTC)
    rev = DollLightService._rev(now)
    assert 0 < rev < 2**32
    later = DollLightService._rev(datetime(2026, 12, 15, tzinfo=UTC))
    assert later > rev


def test_build_bridge_disabled_uses_null_publisher_without_paho() -> None:
    bridge = build_bridge(DollMqttSettings(enabled=False, pair_id="pair-abc"))
    assert isinstance(bridge._publisher, NullPublisher)


def test_bridge_settings_reads_app_settings() -> None:
    app_settings = SimpleNamespace(
        doll_mqtt_enabled=True,
        doll_mqtt_host="10.0.0.5",
        doll_mqtt_port=8883,
        doll_mqtt_pair_id="pair-xyz",
        doll_mqtt_username=None,
        doll_mqtt_password=None,
        doll_mqtt_tls=True,
        doll_mqtt_ca_file=None,
        doll_mqtt_client_id="api-doll",
        doll_mqtt_keepalive=30,
    )
    settings = bridge_settings_from_app_settings(app_settings)
    assert settings.enabled is True
    assert settings.pair_id == "pair-xyz"
    assert settings.tls_enabled is True
    assert settings.port == 8883
