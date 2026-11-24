from __future__ import annotations

import importlib.util
import json
import math
from pathlib import Path
from urllib.error import HTTPError

import sqlalchemy as sa
from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from app import models  # noqa: F401
from app.ai.harness import (
    HarnessResponseGuidanceProvider,
    HarnessTextAnalysisProvider,
    MaMaiHarness,
)
from app.ai.providers import AIProviderRouter
from app.ai.rag import (
    EMBEDDING_DIMENSIONS,
    KnowledgeRetriever,
    evaluate_card_quality,
    load_knowledge_cards_from_dir,
)
from app.ai.seed_rag import seed_knowledge_cards
from app.db import Base
from app.main import create_app
from app.models.knowledge_card import EmbeddingVector, KnowledgeCard
from app.models.mamai import AssistantMessage
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateTable

REPO_ROOT = Path(__file__).resolve().parents[3]
CARDS_DIR = REPO_ROOT / "knowledge" / "cards"
CATALOG_PATH = REPO_ROOT / "knowledge" / "seeds" / "catalog.yaml"
DISTILL_SCRIPT_PATH = REPO_ROOT / "scripts" / "distill_knowledge.py"


def _load_distill_module():
    spec = importlib.util.spec_from_file_location("distill_knowledge", DISTILL_SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _unit_vector(dominant_index: int, secondary_index: int = 0) -> list[float]:
    vec = [0.0] * EMBEDDING_DIMENSIONS
    vec[dominant_index % EMBEDDING_DIMENSIONS] = 1.0
    vec[secondary_index % EMBEDDING_DIMENSIONS] += 0.25
    norm = math.sqrt(sum(val * val for val in vec))
    return [val / norm for val in vec]


def _register(client: TestClient, email: str, nickname: str = "用户") -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple", "nickname": nickname},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> None:
    inv = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert inv.status_code == 201
    bind = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": inv.json()["code"]},
    )
    assert bind.status_code == 201


def test_all_60_curated_cards_validate_and_match_catalog() -> None:
    distill = _load_distill_module()
    ok, errors = distill.validate_cards(cards_dir=CARDS_DIR, catalog_path=CATALOG_PATH)
    assert ok, f"Knowledge card validation errors: {errors}"

    docs = load_knowledge_cards_from_dir(CARDS_DIR)
    assert len(docs) == 60
    films = [doc for doc in docs if doc.category == "film"]
    assert {doc.region for doc in films} >= {"west", "east_asia", "other"}
    assert {doc.work_type for doc in films} >= {"commercial_film", "indie_film", "documentary"}
    for doc in docs:
        assert evaluate_card_quality(doc) == []
        assert doc.reusability_score >= 4


def test_seed_knowledge_cards_offline_and_mocked_embeddings_idempotent(tmp_path) -> None:
    db_path = tmp_path / "seed.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)

    with session_factory() as session:
        offline_report = seed_knowledge_cards(
            session,
            cards_dir=CARDS_DIR,
            skip_embeddings=True,
        )
        assert offline_report.total_cards == 60
        assert offline_report.inserted == 60
        assert offline_report.embedded == 0

    embed_calls = {"count": 0}

    def fake_embed_transport(request, _timeout: float) -> bytes:
        embed_calls["count"] += 1
        payload = json.loads(request.data.decode("utf-8"))
        inputs = payload["input"]
        data = [{"index": idx, "embedding": _unit_vector(idx + 1)} for idx, _ in enumerate(inputs)]
        return json.dumps({"data": data}).encode("utf-8")

    settings = Settings(_env_file=None, ai_enabled=True, zhipu_api_key="zp-seed-key")
    router = AIProviderRouter(settings, transport=fake_embed_transport)

    with session_factory() as session:
        first_embed = seed_knowledge_cards(session, cards_dir=CARDS_DIR, router=router)
        assert first_embed.total_cards == 60
        assert first_embed.inserted == 0
        assert first_embed.embedded == 60
        assert embed_calls["count"] == 4  # 60 cards in batches of 16 -> 4 requests

        rows = session.scalars(select(KnowledgeCard)).all()
        assert len(rows) == 60
        assert all(row.embedding is not None and len(row.embedding) == 1024 for row in rows)

    calls_before_rerun = embed_calls["count"]
    with session_factory() as session:
        rerun = seed_knowledge_cards(session, cards_dir=CARDS_DIR, router=router)
        assert rerun.updated == 0
        assert rerun.embedded == 0
        assert embed_calls["count"] == calls_before_rerun

    engine.dispose()


def test_hybrid_rrf_retriever_fuses_signals_and_degrades_gracefully(tmp_path) -> None:
    db_path = tmp_path / "rag.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)

    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)
        # Add a low-reusability card that must always be excluded by the score >= 4 filter.
        session.add(
            KnowledgeCard(
                id="theory-low-quality-filtered",
                category="theory",
                title="失联",
                source_work="Internal",
                region="general",
                work_type="clinical_framework",
                conflict_tags=["silence_delay", "unannounced_disappearance"],
                applicable_skills=["mamai-chat"],
                reusability_score=3,
                card_payload={
                    "core_insight": "不应被检索到",
                    "empathy_questions": ["q1", "q2"],
                    "phrasing_examples": ["p1", "p2"],
                },
                search_text="失联 刚忙完",
                content_hash="low",
                embedding=_unit_vector(5),
            )
        )
        # Assign deterministic vectors so vector search strongly prefers counselor-01 & film-06.
        c1 = session.get(KnowledgeCard, "counselor-01-ldr-unannounced-disappearance")
        f6 = session.get(KnowledgeCard, "film-06-normal-people-west-drama")
        assert c1 is not None and f6 is not None
        c1.embedding = _unit_vector(5)
        f6.embedding = _unit_vector(5, 7)
        session.commit()

    def ok_embed_transport(_request, _timeout: float) -> bytes:
        return json.dumps({"data": [{"index": 0, "embedding": _unit_vector(5)}]}).encode("utf-8")

    ok_router = AIProviderRouter(
        Settings(
            _env_file=None,
            ai_enabled=True,
            zhipu_api_key="zp-key",
            rag_use_remote_embedding=True,
        ),
        transport=ok_embed_transport,
    )
    retriever = KnowledgeRetriever(session_factory=session_factory, router=ok_router)
    cards = retriever.retrieve(
        skill="mamai-chat",
        query_text="他忙工作失联了好几个小时才回刚忙完，我也怕给他添麻烦一直装作无所谓",
        allow_film=True,
    )
    assert 1 <= len(cards) <= 3
    assert "theory-low-quality-filtered" not in [c.id for c in cards]
    assert "counselor-01-ldr-unannounced-disappearance" in [c.id for c in cards]
    assert sum(1 for c in cards if c.category == "film") <= 1
    assert sum(1 for c in cards if c.category != "film") <= 2

    # Failing embedding endpoint gracefully falls back to tag/keyword retrieval.
    def failing_embed_transport(request, _timeout: float) -> bytes:
        raise HTTPError(request.full_url, 500, "Server Error", {}, None)  # type: ignore[arg-type]

    degraded_router = AIProviderRouter(
        Settings(
            _env_file=None,
            ai_enabled=True,
            zhipu_api_key="zp-key",
            rag_use_remote_embedding=True,
        ),
        transport=failing_embed_transport,
    )
    degraded_retriever = KnowledgeRetriever(session_factory=session_factory, router=degraded_router)
    fallback_cards = degraded_retriever.retrieve(
        skill="response-guidance",
        query_text="他发来你忙吧不用管我，感觉在说反话",
        allow_film=False,
    )
    assert fallback_cards
    assert all(c.category != "film" for c in fallback_cards)
    assert "counselor-03-sarcasm-and-reverse-speech" in [c.id for c in fallback_cards]

    engine.dispose()


def test_retriever_uses_local_matching_without_remote_embedding_by_default(tmp_path) -> None:
    db_path = tmp_path / "rag_local_only.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)

    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)

    remote_calls = {"count": 0}

    def forbid_embed_transport(_request, _timeout: float) -> bytes:
        remote_calls["count"] += 1
        raise AssertionError("remote embedding must not be called by default")

    router = AIProviderRouter(
        Settings(_env_file=None, ai_enabled=True, zhipu_api_key="zp-key"),
        transport=forbid_embed_transport,
    )
    retriever = KnowledgeRetriever(session_factory=session_factory, router=router)
    cards = retriever.retrieve(
        skill="mamai-chat",
        query_text="对方半天不回消息，我好焦急",
        allow_film=True,
    )

    assert remote_calls["count"] == 0
    assert 1 <= len(cards) <= 3
    engine.dispose()


def test_mamai_endpoint_enforces_eight_turn_film_cooldown_and_layer4_injection(tmp_path) -> None:
    db_path = tmp_path / "cooldown.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)

    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)

    captured_payloads: list[list[dict]] = []

    def fake_chat_transport(request, _timeout: float) -> bytes:
        body = json.loads(request.data.decode("utf-8"))
        captured_payloads.append(body["messages"])
        return json.dumps(
            {
                "choices": [
                    {
                        "message": {
                            "content": (
                                "我听见你一直委屈顺着对方很累。"
                                "你可以试着说：「我其实有点介意，我们商量一下好吗？」"
                            )
                        }
                    }
                ]
            }
        ).encode("utf-8")

    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=True,
        deepseek_api_key="ds-rag-key",
    )
    app = create_app(settings=settings, auth_engine=engine)
    router = AIProviderRouter(settings, transport=fake_chat_transport)
    retriever = KnowledgeRetriever(session_factory=session_factory, router=router)
    app.state.ai_harness = MaMaiHarness(settings, router=router, rag_retriever=retriever)

    query = "我一直委屈自己顺从迁就他，隐性牺牲感攒了好多"
    with TestClient(app) as client:
        alice = _register(client, "cooldown@example.com")

        # Turn 1: film card eligible -> injected into Layer 4 and recorded in metadata.
        first = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": query},
        )
        assert first.status_code == 200
        assert any(
            msg["role"] == "system" and "【参考经验框架" in msg["content"]
            for msg in captured_payloads[0]
        )

        # Turns 2..9 (next 8 turns): film card must be suppressed.
        for turn in range(8):
            resp = client.post(
                "/api/v1/mamai/messages",
                headers=_headers(alice),
                json={"content": f"{query}（第{turn + 2}轮）"},
            )
            assert resp.status_code == 200

        # Turn 10: Turn 1 has aged out of the last 8 assistant turns -> film allowed again.
        tenth = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": query},
        )
        assert tenth.status_code == 200

    with session_factory() as session:
        assistant_rows = session.scalars(
            select(AssistantMessage)
            .where(AssistantMessage.role == "assistant")
            .order_by(AssistantMessage.created_at.asc(), AssistantMessage.id.asc())
        ).all()
        assert len(assistant_rows) == 10
        assert assistant_rows[0].message_metadata["rag_film_used"] is True
        assert any(
            cid.startswith("film-") for cid in assistant_rows[0].message_metadata["rag_card_ids"]
        )
        for middle_row in assistant_rows[1:9]:
            assert middle_row.message_metadata["rag_film_used"] is False
            assert not any(
                cid.startswith("film-") for cid in middle_row.message_metadata["rag_card_ids"]
            )
        assert assistant_rows[9].message_metadata["rag_film_used"] is True

    engine.dispose()


def test_private_vent_and_response_guidance_inject_rag_without_films(tmp_path) -> None:
    db_path = tmp_path / "skills.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)

    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)

    seen_calls: list[list[dict]] = []

    def fake_skill_transport(request, _timeout: float) -> bytes:
        messages = json.loads(request.data.decode("utf-8"))["messages"]
        seen_calls.append(messages)
        system_blob = "\n".join(msg["content"] for msg in messages if msg["role"] == "system")
        if "Private Vent" in system_blob:
            content = json.dumps(
                {
                    "analysis": {
                        "surface_emotion": "心里有些委屈和落空",
                        "triggering_event": "对方忙碌失联几小时后才简短回复",
                        "possible_need": "希望能提前收到一点交代，让自己踏实一些",
                        "desired_response": "希望被看见并约定下次提前打个招呼",
                    },
                    "drafts": {
                        "emotion_only": "今天等久了一直没消息，我心里有点落空和委屈。",
                        "need_minimal": "忙起来我理解的，下次连续忙前提前跟我说一声好吗？",
                        "original": "placeholder",
                    },
                },
                ensure_ascii=False,
            )
        else:
            content = json.dumps(
                {
                    "guidance": {
                        "empathy": "听你这样说好像有点委屈，刚才忙着没顾上及时陪你真不好意思。",
                        "listening": "我这会儿忙完啦，是不是刚才有哪里让你觉得孤单啦？",
                        "action": "方便的话我们现在语音十分钟，我专心听你说说今天的事。",
                    },
                    "context": {
                        "observations": ["伴侣发来“你忙吧不用管我”"],
                        "guesses": ["可能因为等待时间较长而带着一点小委屈，这需要确认。"],
                    },
                },
                ensure_ascii=False,
            )
        return json.dumps({"choices": [{"message": {"content": content}}]}).encode("utf-8")

    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=True,
        deepseek_api_key="ds-skill-key",
    )
    app = create_app(settings=settings, auth_engine=engine)
    router = AIProviderRouter(settings, transport=fake_skill_transport)
    retriever = KnowledgeRetriever(session_factory=session_factory, router=router)
    harness = MaMaiHarness(settings, router=router, rag_retriever=retriever)
    app.state.ai_harness = harness
    app.state.private_vent_provider = HarnessTextAnalysisProvider(harness)
    app.state.response_guidance_provider = HarnessResponseGuidanceProvider(harness)

    with TestClient(app) as client:
        alice = _register(client, "skill-a@example.com")
        bob = _register(client, "skill-b@example.com")
        _pair(client, alice, bob)

        partner_msg = client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "rag-msg-0001"},
            json={"content": "你忙吧，不用管我了。"},
        )
        assert partner_msg.status_code == 201
        msg_id = partner_msg.json()["id"]

        vent = client.post(
            "/api/v1/private-vents",
            headers=_headers(alice),
            json={"text": "他忙工作失联好几个小时只回刚忙完，我心里委屈又慌"},
        )
        assert vent.status_code == 201

        guidance = client.post(
            f"/api/v1/messages/{msg_id}/response-guidance",
            headers=_headers(alice),
        )
        assert guidance.status_code == 200

    assert len(seen_calls) == 2
    for req_messages in seen_calls:
        rag_system = [
            m["content"]
            for m in req_messages
            if m["role"] == "system" and "【参考经验框架" in m["content"]
        ]
        assert rag_system, "Expected RAG framework card in Layer 4"
        assert "轻量镜鉴" not in rag_system[0]

    engine.dispose()


def test_distillation_pipeline_strips_think_and_repairs_once() -> None:
    distill = _load_distill_module()
    catalog = distill.load_seed_catalog(CATALOG_PATH)
    seed = catalog[0]

    calls = {"count": 0}
    bad_json = json.dumps(
        {
            "reusability_score": 3,
            "core_insight": "识别冲突里的指责与防卫动作，及时回到感受。",
            "ldr_scenarios": ["等待消息超时发生争执", "各自加班情绪崩溃互怼"],
            "empathy_questions": [
                "从依恋理论来说，你现在是不是触发了防卫机制？",
                "最让你委屈的是什么？",
            ],
            "phrasing_examples": [
                "我刚才等不到消息有点慌。",
                "我们一起先缓一缓再聊好吗？",
            ],
            "anti_jargon_note": "用日常语言陪伴",
            "conflict_tags": ["criticism_defensiveness", "soft_startup"],
        },
        ensure_ascii=False,
    )
    good_json = json.dumps(
        {
            "reusability_score": 5,
            "core_insight": "把贴性格标签的指责转向具体事件里的感受，避免互怼升级。",
            "ldr_scenarios": ["等待消息超时后脱口而出指责", "被抱怨后立刻反击翻旧账"],
            "empathy_questions": [
                "刚才那瞬间最让你心里发紧的是哪件具体小事？",
                "如果先不给对方贴评判，你最想让他看见你哪份委屈？",
            ],
            "phrasing_examples": [
                "刚才等久了心里有点发慌，下次忙之前提前说一句好吗？",
                "我们先歇二十分钟降降温，待会接着聊好吗？",
            ],
            "anti_jargon_note": "禁止术语说教",
            "conflict_tags": ["criticism_defensiveness", "soft_startup"],
        },
        ensure_ascii=False,
    )

    def fake_thinking_transport(_request, _timeout: float) -> bytes:
        calls["count"] += 1
        raw = bad_json if calls["count"] == 1 else good_json
        return json.dumps(
            {"choices": [{"message": {"content": f"<think>内部推理步骤</think>\n{raw}"}}]}
        ).encode("utf-8")

    router = AIProviderRouter(
        Settings(_env_file=None, ai_enabled=True, zhipu_api_key="zp-think-key"),
        transport=fake_thinking_transport,
    )
    doc = distill.distill_seed_to_document(seed, router, max_repairs=1)
    assert calls["count"] == 2
    assert doc.reusability_score == 5
    assert evaluate_card_quality(doc) == []


def test_alembic_single_head_and_portable_pgvector_ddl() -> None:
    alembic_cfg = AlembicConfig(str(REPO_ROOT / "apps" / "api" / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(REPO_ROOT / "apps" / "api" / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)
    heads = script.get_heads()
    assert len(heads) == 1
    assert script.get_revision("0014_knowledge_cards_pgvector") is not None

    table = sa.Table(
        "knowledge_cards_ddl_probe",
        sa.MetaData(),
        sa.Column("embedding", EmbeddingVector(1024)),
    )
    pg_ddl = str(CreateTable(table).compile(dialect=postgresql.dialect()))
    sqlite_ddl = str(CreateTable(table).compile(dialect=sqlite.dialect()))
    assert "vector(1024)" in pg_ddl
    assert "TEXT" in sqlite_ddl
