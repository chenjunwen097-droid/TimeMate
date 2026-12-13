import logging
import time
from urllib.error import URLError

import pytest
from app.ai.harness import MaMaiHarness
from app.ai.providers import AICallError, AIProviderRouter
from app.settings import Settings


def make_settings(**overrides):
    base = dict(
        ai_enabled=True,
        deepseek_api_key="test-key-deepseek",
        zhipu_api_key="test-key-zhipu",
        ai_timeout_seconds=25.0,
        ai_total_deadline_seconds=0.3,
    )
    base.update(overrides)
    return Settings(**base)


def test_chat_total_deadline_caps_candidate_timeouts():
    timeouts = []

    def transport(request, timeout):
        timeouts.append(timeout)
        time.sleep(0.12)
        raise URLError("boom")

    router = AIProviderRouter(make_settings(), transport=transport)
    start = time.monotonic()
    with pytest.raises(AICallError):
        router.chat("primary", [{"role": "user", "content": "hi"}])
    elapsed = time.monotonic() - start
    assert timeouts and all(t <= 0.3 for t in timeouts)
    # deadline stops trying further candidates promptly
    assert elapsed < 1.0
    assert len(timeouts) <= 3


def test_harness_fallback_logs(caplog):
    settings = make_settings(ai_total_deadline_seconds=5)

    def transport(request, timeout):
        raise URLError("down")

    router = AIProviderRouter(settings, transport=transport)
    harness = MaMaiHarness(settings, router=router)
    with caplog.at_level(logging.WARNING):
        result = harness.analyze_private_vent("我今天有点难过，想说说话")
    assert result is not None
    assert "fallback" in caplog.text.lower() or "降级" in caplog.text
