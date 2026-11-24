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


def test_primary_route_prefers_deepseek_and_cascades_glm_flash_on_failure() -> None:
    settings = _live_settings()
    recorded_bodies: list[dict] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        recorded_bodies.append(body)
        if body["model"] in {"deepseek-chat", "glm-4.7-flash", "glm-4.5-flash"}:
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
        "deepseek-chat",
        "glm-4.7-flash",
        "glm-4.5-flash",
        "glm-4-flash-250414",
    ]
    assert recorded_bodies[1]["thinking"] == {"type": "disabled"}
    assert recorded_bodies[1]["response_format"] == {"type": "json_object"}
    assert recorded_bodies[2]["thinking"] == {"type": "disabled"}
    assert recorded_bodies[2]["response_format"] == {"type": "json_object"}
    assert "thinking" not in recorded_bodies[3]
    assert "response_format" not in recorded_bodies[3]


def test_primary_route_calls_deepseek_first_when_configured() -> None:
    settings = _live_settings()
    tried_models: list[str] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        tried_models.append(body["model"])
        return _openai_json("DeepSeek 主路由回复成功")

    router = AIProviderRouter(settings, transport=fake_transport)
    result = router.chat("primary", [{"role": "user", "content": "抱抱我"}])

    assert result.provider == "deepseek"
    assert result.model == "deepseek-chat"
    assert tried_models == ["deepseek-chat"]


def test_fast_async_route_still_prefers_glm_flash_before_deepseek() -> None:
    settings = _live_settings()
    tried_models: list[str] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        tried_models.append(body["model"])
        return _openai_json("GLM fast_async 成功")

    router = AIProviderRouter(settings, transport=fake_transport)
    result = router.chat("fast_async", [{"role": "user", "content": "压缩摘要"}])

    assert result.provider == "zhipu"
    assert result.model == "glm-4.5-flash"
    assert tried_models == ["glm-4.5-flash"]


def test_bilateral_relay_context_uses_directional_role_envelope_not_bare_user_chat() -> None:
    messages = build_messages("bilateral-relay", user_input="我想你啦")
    system_text = "\n".join(m["content"] for m in messages if m["role"] == "system")
    user_msgs = [m["content"] for m in messages if m["role"] == "user"]

    assert "同人称" in system_text or "发送者" in system_text
    assert len(user_msgs) == 1
    assert '<draft_to_rewrite speaker="我" target="伴侣">' in user_msgs[0]
    assert "我想你啦" in user_msgs[0]


def test_bilateral_relay_catches_perspective_inversion_and_repairs_for_warm_draft() -> None:
    settings = _live_settings()
    calls = {"count": 0}

    inverted_reply = json.dumps(
        {
            "valence": "warm_or_neutral",
            "emotion_detected": "表达了深深的思念与对陪伴的渴望。",
            "gentle_draft": "听到你这么说，我感到特别温暖和想念你。",
            "empathy_draft": "我也很想你，能感受到你对我的这份心意。",
        }
    )
    repaired_same_perspective = json.dumps(
        {
            "valence": "warm_or_neutral",
            "emotion_detected": "这句话里带着直接而温柔的想念，希望彼此靠近。",
            "gentle_draft": "突然好想你呀，真希望能立刻飞到你身边抱抱你。",
            "empathy_draft": "这会儿满脑子都是你，忙完了我们多说会儿话好不好？",
        }
    )

    def fake_transport(_request, _timeout: float) -> bytes:
        calls["count"] += 1
        return _openai_json(inverted_reply if calls["count"] == 1 else repaired_same_perspective)

    router = AIProviderRouter(settings, transport=fake_transport)
    harness = MaMaiHarness(settings, router=router)
    result = harness.translate_bilateral_message("我想你啦")

    assert calls["count"] == 2
    assert "听到你这么说" not in result.gentle_draft
    assert "我也很想你" not in result.empathy_draft
    assert result.valence == "warm_or_neutral"
    assert result.can_send_original_directly is True
    assert result.gentle_label == "推荐版本一 · 更细腻温暖"
    assert result.empathy_label == "推荐版本二 · 更自然俏皮"


def test_bilateral_relay_valence_fallback_for_warm_vs_harsh_inputs() -> None:
    settings = Settings(_env_file=None, ai_enabled=False)
    harness = MaMaiHarness(settings)

    warm = harness.translate_bilateral_message("我想你啦")
    assert warm.valence == "warm_or_neutral"
    assert warm.can_send_original_directly is True
    assert "委屈" not in warm.emotion_detected
    assert "委屈" not in warm.gentle_draft
    assert "听到你这么说" not in warm.gentle_draft
    assert warm.gentle_label == "推荐版本一 · 更细腻温暖"

    harsh = harness.translate_bilateral_message("你每次都这样，烦死了，根本不管我")
    assert harsh.valence == "harsh_or_blaming"
    assert harsh.can_send_original_directly is False
    assert harsh.gentle_label == "推荐版本一 · 去刺留心意"
    assert harsh.empathy_label == "推荐版本二 · 共情软着陆"


def test_mamai_chat_casual_vent_does_not_force_question_cards() -> None:
    settings = Settings(_env_file=None, ai_enabled=False)
    harness = MaMaiHarness(settings)

    casual = harness.reply_mamai_chat(user_input="今天上班好累，就想找你聊聊")
    assert casual.questions == []
    assert casual.content
