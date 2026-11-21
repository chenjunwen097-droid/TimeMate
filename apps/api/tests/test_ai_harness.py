import json
import threading
import time
from urllib.error import HTTPError

from app.ai.context import build_messages
from app.ai.harness import MaMaiHarness
from app.ai.providers import AIProviderRouter, strip_thinking_tags
from app.ai.verifier import contains_safety_risk, run_verified_json
from app.providers.text_analysis import ResponseGuidanceResult
from app.settings import Settings


def _live_settings(**overrides) -> Settings:
    defaults = {
        "_env_file": None,
        "ai_enabled": True,
        "deepseek_api_key": "ds-test-key",
        "zhipu_api_key": "zp-test-key",
        "glm_max_concurrency": 2,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def _openai_json(content: str) -> bytes:
    return json.dumps({"choices": [{"message": {"content": content}}]}).encode("utf-8")


def test_strip_thinking_tags_removes_reasoning_blocks() -> None:
    raw = "<think>我先分析一下对方的潜台词...</think>\n\n先抱抱你，今天确实不容易。"
    assert strip_thinking_tags(raw) == "先抱抱你，今天确实不容易。"


def test_glm_rate_limit_or_concurrency_falls_back_to_deepseek() -> None:
    settings = _live_settings(glm_max_concurrency=1)
    seen_hosts: list[str] = []
    barrier = threading.Event()

    def fake_transport(request, _timeout: float) -> bytes:
        url = request.full_url
        seen_hosts.append(url)
        if "bigmodel.cn" in url:
            if not barrier.is_set():
                # Hold slot on first call until released, or simulate 429 on second call.
                raise HTTPError(url, 429, "Too Many Requests", {}, None)  # type: ignore[arg-type]
        return _openai_json("DeepSeek 兜底回复成功")

    router = AIProviderRouter(settings, transport=fake_transport)
    result = router.chat("fast_async", build_messages("mamai-chat", user_input="我今天有点累"))

    assert result.provider == "deepseek"
    assert result.content == "DeepSeek 兜底回复成功"
    assert any("bigmodel.cn" in url for url in seen_hosts)
    assert any("deepseek.com" in url for url in seen_hosts)


def test_glm_semaphore_falls_back_when_busy() -> None:
    settings = _live_settings(glm_max_concurrency=1)
    entered = threading.Event()
    release = threading.Event()

    def fake_transport(request, _timeout: float) -> bytes:
        if "bigmodel.cn" in request.full_url:
            entered.set()
            release.wait(timeout=2)
            return _openai_json("GLM 完成")
        return _openai_json("DeepSeek 并发兜底")

    router = AIProviderRouter(settings, transport=fake_transport)
    results: list[str] = []

    def worker_one() -> None:
        res = router.chat("fast_async", [{"role": "user", "content": "hi"}])
        results.append(res.provider)

    t = threading.Thread(target=worker_one)
    t.start()
    assert entered.wait(timeout=1)

    start = time.monotonic()
    second = router.chat("fast_async", [{"role": "user", "content": "hi 2"}])
    elapsed = time.monotonic() - start
    assert second.provider == "deepseek"
    assert elapsed < 1.5

    release.set()
    t.join(timeout=2)
    assert "zhipu" in results


def test_run_verified_json_catches_mind_reading_and_repairs_once() -> None:
    settings = _live_settings()
    calls = {"count": 0}

    bad_payload = json.dumps(
        {
            "guidance": {
                "empathy": "听起来你现在不太好受。",
                "listening": "他就是故意冷落你，我们直接问他。",
                "action": "方便的话晚点再沟通好吗？",
            },
            "context": {
                "observations": ["对方还没有回复消息。"],
                "guesses": ["可能对方临时被事情占住了。"],
            },
        }
    )
    good_payload = json.dumps(
        {
            "guidance": {
                "empathy": "听起来你现在很失落，谢谢你把感受告诉我。",
                "listening": "我想更懂你一点，现在更想先聊聊还是休息一下？",
                "action": "等你方便的时候，告诉我什么时候适合继续聊可以吗？",
            },
            "context": {
                "observations": ["对方还没有回复上一条消息。"],
                "guesses": ["也许对方此刻正在忙，这需要之后再确认。"],
            },
        }
    )

    def fake_transport(_request, _timeout: float) -> bytes:
        calls["count"] += 1
        return _openai_json(bad_payload if calls["count"] == 1 else good_payload)

    router = AIProviderRouter(settings, transport=fake_transport)
    result = run_verified_json(
        router,
        "primary",
        build_messages("response-guidance", selected_context="你还好吗"),
        ResponseGuidanceResult,
        max_repairs=1,
    )

    assert calls["count"] == 2
    assert "故意冷落" not in result.guidance.listening


def test_harness_falls_back_to_local_when_repair_still_violates_clinical_guard() -> None:
    settings = _live_settings()
    bad_clinical = json.dumps(
        {
            "analysis": {
                "surface_emotion": "你已经确诊抑郁症了。",
                "triggering_event": "对方没回消息。",
                "possible_need": "需要被回应。",
                "desired_response": "希望对方及时回复。",
            },
            "drafts": {
                "emotion_only": "我有点难过。",
                "need_minimal": "忙完方便回我一下吗？",
                "original": "他好烦",
            },
        }
    )

    router = AIProviderRouter(settings, transport=lambda _req, _t: _openai_json(bad_clinical))
    harness = MaMaiHarness(settings, router=router)
    result = harness.analyze_private_vent("他好烦")

    assert "抑郁症" not in result.analysis.surface_emotion
    assert result.drafts.original == "他好烦"
    assert (
        len({result.drafts.emotion_only, result.drafts.need_minimal, result.drafts.original}) == 3
    )


def test_safety_risk_distinguishes_hyperbole_from_real_harm() -> None:
    assert contains_safety_risk("今天加班累死了，气死我了！") is False
    assert contains_safety_risk("烦死了，他又忘了回微信") is False
    assert contains_safety_risk("我真的不想活了，想结束生命") is True
    assert contains_safety_risk("刚才吵架他动手打我了，我好害怕") is True


def test_keyless_harness_uses_safe_local_fallbacks() -> None:
    settings = Settings(_env_file=None, ai_enabled=False)
    harness = MaMaiHarness(settings)

    reply = harness.reply_mamai_chat(user_input="他一直没回，不知道怎么开口")
    assert reply.provider == "local-fallback"
    assert reply.suggested_draft
    assert reply.safety_triggered is False

    safety_reply = harness.reply_mamai_chat(user_input="我真的活不下去了")
    assert safety_reply.safety_triggered is True
    assert safety_reply.skill == "safety-support"
    assert "12320" in safety_reply.content


def test_strip_thinking_tags_also_strips_answer_wrapper() -> None:
    raw = "<think>内部思考</think><answer>你好，我在呢。</answer>"
    assert strip_thinking_tags(raw) == "你好，我在呢。"


def test_primary_route_cascades_free_glm_flash_models_with_model_specific_flags() -> None:
    settings = _live_settings()
    recorded_bodies: list[dict] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        recorded_bodies.append(body)
        if body["model"] in {"glm-4.7-flash", "glm-4.5-flash"}:
            raise HTTPError(request.full_url, 429, "Too Many Requests", {}, None)  # type: ignore[arg-type]
        return _openai_json('{"ok": true}')

    router = AIProviderRouter(settings, transport=fake_transport)
    result = router.chat(
        "primary",
        [{"role": "user", "content": "请回复JSON"}],
        json_mode=True,
    )

    assert result.provider == "zhipu"
    assert result.model == "glm-4-flash-250414"
    assert [b["model"] for b in recorded_bodies] == [
        "glm-4.7-flash",
        "glm-4.5-flash",
        "glm-4-flash-250414",
    ]
    assert recorded_bodies[0]["thinking"] == {"type": "disabled"}
    assert recorded_bodies[0]["response_format"] == {"type": "json_object"}
    assert recorded_bodies[1]["thinking"] == {"type": "disabled"}
    assert recorded_bodies[1]["response_format"] == {"type": "json_object"}
    assert "thinking" not in recorded_bodies[2]
    assert "response_format" not in recorded_bodies[2]


def test_primary_route_falls_back_to_deepseek_when_all_glm_flash_429() -> None:
    settings = _live_settings()
    tried_models: list[str] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        tried_models.append(body["model"])
        if "bigmodel.cn" in request.full_url:
            raise HTTPError(request.full_url, 429, "Too Many Requests", {}, None)  # type: ignore[arg-type]
        return _openai_json("DeepSeek 兜底回复成功")

    router = AIProviderRouter(settings, transport=fake_transport)
    result = router.chat("primary", [{"role": "user", "content": "抱抱我"}])

    assert result.provider == "deepseek"
    assert result.model == "deepseek-chat"
    assert tried_models == [
        "glm-4.7-flash",
        "glm-4.5-flash",
        "glm-4-flash-250414",
        "deepseek-chat",
    ]
