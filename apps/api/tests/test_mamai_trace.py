"""Trace 埋点守卫：落库、脱敏、私密倾诉排除、内部查询鉴权、保留期清理。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.db import Base
from app.models.trace import MaMaiTrace, MaMaiTraceSpan
from app.settings import Settings
from app.trace.recorder import TraceRecorder, current_trace, redact_text
from app.trace.retention import cleanup_expired_traces
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker


def _factory(tmp_path):
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'trace.db'}")
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, expire_on_commit=False)


def test_trace_persists_with_spans_and_redaction(tmp_path) -> None:
    factory = _factory(tmp_path)
    recorder = TraceRecorder(session_factory=factory, enabled=True)
    with recorder.trace(
        scene_type="mamai_chat",
        skill="mamai-chat",
        user_id="user-secret-id",
        input_text="我的邮箱 a@b.com 电话 13812345678，今天好累",
    ) as ctx:
        assert current_trace() is ctx
        ctx.record_span(
            kind="llm",
            name="chat:primary",
            provider="deepseek",
            model="deepseek-chat",
            status="ok",
            latency_ms=120.0,
            ttft_ms=40.0,
            prompt_tokens=100,
            completion_tokens=50,
        )
        ctx.set_output("慢慢来，我陪你。", provider="deepseek", model="deepseek-chat")
        ctx.set_rag_cards([{"id": "card-1", "category": "theory", "rrf_score": 0.9}])
        ctx.add_guardrail_hit("output_guardrail")
    with factory() as session:
        trace = session.scalar(select(MaMaiTrace))
        spans = session.scalars(select(MaMaiTraceSpan)).all()
    assert trace is not None
    assert trace.scene_type == "mamai_chat"
    assert trace.prompt_version
    assert trace.user_hash and "user-secret-id" not in trace.user_hash
    assert "a@b.com" not in (trace.input_redacted or "")
    assert "13812345678" not in (trace.input_redacted or "")
    assert trace.total_tokens == 150
    assert trace.rag_cards_json[0]["id"] == "card-1"
    assert trace.guardrail_hits_json == ["output_guardrail"]
    assert len(spans) == 1 and spans[0].ttft_ms == 40.0


def test_private_vent_never_traced(tmp_path) -> None:
    factory = _factory(tmp_path)
    recorder = TraceRecorder(session_factory=factory, enabled=True)
    with recorder.trace(scene_type="private_vent", skill="private-vent-reflection") as ctx:
        assert ctx is None
        assert current_trace() is None
    with factory() as session:
        assert session.scalar(select(MaMaiTrace)) is None


def test_redact_text_masks_contact_details() -> None:
    out = redact_text("联系我 test@example.com 或 13900001111")
    assert "test@example.com" not in out
    assert "13900001111" not in out


def test_retention_cleanup(tmp_path) -> None:
    factory = _factory(tmp_path)
    old = datetime.now(UTC) - timedelta(days=120)
    with factory() as session:
        session.add(
            MaMaiTrace(
                id="old-trace",
                scene_type="mamai_chat",
                skill="mamai-chat",
                prompt_version="v1",
                status="ok",
                created_at=old,
            )
        )
        session.add(
            MaMaiTraceSpan(
                id="old-span", trace_id="old-trace", kind="llm", name="chat", status="ok"
            )
        )
        session.commit()
    report = cleanup_expired_traces(session_factory=factory, retention_days=90)
    assert report.traces_deleted == 1
    with factory() as session:
        assert session.scalar(select(MaMaiTrace)) is None
        assert session.scalar(select(MaMaiTraceSpan)) is None


def test_internal_trace_api_requires_admin_token(auth_runtime) -> None:
    client, _factory_unused = auth_runtime
    assert client.get("/api/v1/internal/traces").status_code in (401, 403, 404)


def test_settings_trace_defaults() -> None:
    settings = Settings()
    assert settings.trace_enabled is True
    assert settings.trace_retention_days == 90


def test_harness_reply_traced_and_private_vent_excluded(tmp_path) -> None:
    from app.ai.harness import MaMaiHarness

    factory = _factory(tmp_path)
    settings = Settings(ai_enabled=False)
    harness = MaMaiHarness(
        settings,
        trace_recorder=TraceRecorder(session_factory=factory, enabled=True),
    )
    result = harness.reply_mamai_chat(user_input="今天有点累", _trace_user_id="u1")
    assert result.content
    harness.analyze_private_vent("这是私密倾诉内容，不该进 trace")
    with factory() as session:
        traces = session.scalars(select(MaMaiTrace)).all()
    assert len(traces) == 1
    assert traces[0].scene_type == "mamai_chat"
    assert traces[0].user_hash
    assert "私密倾诉" not in (traces[0].input_redacted or "")
