"""Optional MQTT bridge from phone-side doll-light writes to the ESP32 doll.

Why this module exists
----------------------
The mobile app talks to FastAPI over REST/WS. The ESP32 ``presence`` firmware
talks MQTT (``pet/{pair}/{slot}/...``). Before this bridge the two sides never
met: a state/miss written on the phone only reached the *other phone* through
the ``/messages/live`` channel, never a doll.

Design constraints (kept deliberately strict):

* **No hard dependency.** ``paho-mqtt`` is imported lazily only when the bridge
  is enabled. Disabled (the default) installs and tests run exactly as before.
* **Pure mapping.** Topic/payload construction is a set of small pure functions
  so it can be unit-tested without a broker.
* **Fail-open.** A broker publish error is logged and swallowed. Losing a light
  update must never fail a REST call that already committed to the database.
* **A/B slots.** The firmware identifies a doll by ``DEV_ID`` (A or B). The
  backend identifies a user by ``user_id``. ``resolve_slot`` is the one place
  that maps a user to its烧录 slot, driven by ``device_label`` on the binding.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any, Protocol

logger = logging.getLogger(__name__)

# The four true states the firmware's mapState() understands.
TRUE_STATES = ("home", "out", "presleep", "sleep")


class MqttPublisher(Protocol):
    """Minimal surface the bridge needs; paho's client satisfies it."""

    def publish(
        self,
        topic: str,
        payload: str,
        *,
        qos: int = 1,
        retain: bool = False,
    ) -> None: ...


class NullPublisher:
    """Discard everything. Used when the bridge is disabled."""

    def publish(
        self,
        topic: str,
        payload: str,
        *,
        qos: int = 1,
        retain: bool = False,
    ) -> None:
        return None


@dataclass(frozen=True)
class DollMqttSettings:
    """Values needed to build a bridge. Populated from ``Settings`` in main.py."""

    enabled: bool = False
    host: str = ""
    port: int = 1883
    pair_id: str = ""
    username: str | None = None
    password: str | None = None
    tls_enabled: bool = False
    ca_file: str | None = None
    client_id: str = "timemate-api-doll"
    keepalive: int = 60


def resolve_slot(device_label: str | None) -> str | None:
    """Map a binding's ``device_label`` onto the firmware's A/B slot.

    Accepts the common spellings a user might type in the binding screen
    (``A``/``B``, ``doll-a``/``doll-b``, ``玩偶A``). Returns ``None`` when the
    label is absent or ambiguous — an unresolvable doll is simply not driven,
    which is safer than guessing and lighting the wrong person's doll.
    """
    if not device_label:
        return None
    label = device_label.strip().lower()
    if label in ("a", "doll-a", "doll_a", "dolla", "玩偶a", "玩偶 a"):
        return "A"
    if label in ("b", "doll-b", "doll_b", "dollb", "玩偶b", "玩偶 b"):
        return "B"
    return None


def presence_topic(pair_id: str, slot: str) -> str:
    return f"pet/{pair_id}/{slot}/presence"


def cmd_topic(pair_id: str, slot: str) -> str:
    return f"pet/{pair_id}/{slot}/cmd"


def miss_topic(pair_id: str, slot: str) -> str:
    return f"pet/{pair_id}/{slot}/miss"


def presence_payload(state: str, rev: int) -> str:
    """Firmware's applyPresence() reads ``st`` and ``rev`` (``ts`` ignored)."""
    return json.dumps({"st": state, "rev": int(rev)}, separators=(",", ":"))


def dnd_payload(enabled: bool) -> str:
    """Firmware's cmd handler reads a bool/int ``dnd``."""
    return json.dumps({"dnd": 1 if enabled else 0}, separators=(",", ":"))


def brightness_payload(brightness_percent: int) -> str:
    """App uses 10–100%, firmware's cmd handler uses 0–255."""
    pct = max(10, min(100, int(brightness_percent)))
    duty = round(pct * 255 / 100)
    return json.dumps({"brightness": duty}, separators=(",", ":"))


def miss_payload(miss_id: str, level: int = 1) -> str:
    """Firmware's miss handler reads ``id`` (receipt) and ``lvl``."""
    return json.dumps({"id": miss_id, "lvl": max(1, min(9, int(level)))}, separators=(",", ":"))


class DollMqttBridge:
    """Publishes phone-side doll changes onto the firmware's MQTT topics.

    One instance is shared process-wide. ``pair_id`` comes from settings and
    must match ``CFG_PAIR_ID`` compiled into both dolls.
    """

    def __init__(self, settings: DollMqttSettings, publisher: MqttPublisher | None = None):
        self.settings = settings
        self._publisher = publisher if publisher is not None else NullPublisher()

    @property
    def enabled(self) -> bool:
        return self.settings.enabled and bool(self.settings.pair_id)

    def publish_state(self, *, slot: str | None, state: str, rev: int) -> None:
        """A user's true state → *their own* doll's presence topic.

        The receiving doll subscribes to the peer's presence and lights up; the
        sender's own doll subscribes to the same topic to decide 守夜 (sleep).
        """
        if not self.enabled or slot is None or state not in TRUE_STATES:
            return
        self._safe_publish(
            presence_topic(self.settings.pair_id, slot),
            presence_payload(state, rev),
            retain=True,
        )

    def publish_dnd(self, *, slot: str | None, enabled: bool) -> None:
        if not self.enabled or slot is None:
            return
        self._safe_publish(
            cmd_topic(self.settings.pair_id, slot),
            dnd_payload(enabled),
            retain=False,
        )

    def publish_brightness(self, *, slot: str | None, brightness_percent: int) -> None:
        if not self.enabled or slot is None:
            return
        self._safe_publish(
            cmd_topic(self.settings.pair_id, slot),
            brightness_payload(brightness_percent),
            retain=False,
        )

    def publish_miss(self, *, slot: str | None, miss_id: str) -> None:
        """A miss is delivered to the *receiver's* doll (the one that lights)."""
        if not self.enabled or slot is None or not miss_id:
            return
        self._safe_publish(
            miss_topic(self.settings.pair_id, slot),
            miss_payload(miss_id),
            retain=False,
        )

    def _safe_publish(self, topic: str, payload: str, *, retain: bool) -> None:
        try:
            self._publisher.publish(topic, payload, qos=1, retain=retain)
        except Exception:  # noqa: BLE001 - fail-open by design, see module docstring
            logger.exception("[doll-mqtt] publish failed on %s", topic)


def create_paho_publisher(settings: DollMqttSettings) -> MqttPublisher:
    """Build a paho client. Imported lazily so paho stays an optional dep."""
    import paho.mqtt.client as mqtt  # type: ignore[import-not-found]

    client = mqtt.Client(
        mqtt.CallbackAPIVersion.VERSION2,
        client_id=settings.client_id,
    )
    if settings.username:
        client.username_pw_set(settings.username, settings.password)
    if settings.tls_enabled:
        client.tls_set(ca_certs=settings.ca_file or None)
    client.connect_async(settings.host, settings.port, keepalive=settings.keepalive)
    client.loop_start()
    return client


def build_bridge(settings: DollMqttSettings) -> DollMqttBridge:
    """Factory used by app startup: disabled → NullPublisher, no paho import."""
    if not settings.enabled or not settings.pair_id:
        return DollMqttBridge(settings)
    try:
        publisher = create_paho_publisher(settings)
    except Exception:  # noqa: BLE001 - a broken broker must not stop the API
        logger.exception("[doll-mqtt] broker init failed; bridge degrades to no-op")
        publisher = NullPublisher()
    return DollMqttBridge(settings, publisher)


def bridge_settings_from_app_settings(app_settings: Any) -> DollMqttSettings:
    """Read TIMEMATE_DOLL_MQTT_* fields off the main Settings object."""
    return DollMqttSettings(
        enabled=bool(getattr(app_settings, "doll_mqtt_enabled", False)),
        host=str(getattr(app_settings, "doll_mqtt_host", "") or ""),
        port=int(getattr(app_settings, "doll_mqtt_port", 1883)),
        pair_id=str(getattr(app_settings, "doll_mqtt_pair_id", "") or ""),
        username=getattr(app_settings, "doll_mqtt_username", None),
        password=getattr(app_settings, "doll_mqtt_password", None),
        tls_enabled=bool(getattr(app_settings, "doll_mqtt_tls", False)),
        ca_file=getattr(app_settings, "doll_mqtt_ca_file", None),
        client_id=str(getattr(app_settings, "doll_mqtt_client_id", "timemate-api-doll")),
        keepalive=int(getattr(app_settings, "doll_mqtt_keepalive", 60)),
    )
