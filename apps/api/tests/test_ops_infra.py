"""Ticket 06: B9 dockerignore + I25 CI + B10 backup/runbook + I26 logs + I27 RAG."""

import json
import logging
import stat
from pathlib import Path

import yaml
from app import models  # noqa: F401
from app.ai.providers import AIProviderRouter
from app.ai.rag import KnowledgeRetriever
from app.ai.seed_rag import seed_knowledge_cards
from app.db import Base
from app.main import create_app
from app.models.knowledge_card import KnowledgeCard
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]
CARDS_DIR = REPO_ROOT / "knowledge" / "cards"


def test_dockerignore_allowlists_knowledge():
    lines = [
        line.strip()
        for line in (REPO_ROOT / ".dockerignore").read_text().splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    assert "!knowledge/**" in lines or "!knowledge" in lines
    dockerfile = (REPO_ROOT / "apps/api/Dockerfile").read_text()
    assert "COPY knowledge" in dockerfile


def test_ci_workflow_gates_master_with_tests_and_docker_build():
    workflow = yaml.safe_load((REPO_ROOT / ".github/workflows/ci.yml").read_text())
    triggers = workflow.get(True) or workflow.get("on")  # YAML 1.1 parses `on:` as True
    assert "master" in triggers["push"]["branches"]
    assert workflow["permissions"] == {"contents": "read"}
    text = (REPO_ROOT / ".github/workflows/ci.yml").read_text()
    for needle in (
        "pytest apps/api/tests",
        "ruff check",
        "jest",
        "tsc --noEmit",
        "expo lint",
        "docker build",
        "apps/api/Dockerfile",
    ):
        assert needle in text, needle


def test_apk_workflow_has_permissions_and_no_swallowed_failures():
    text = (REPO_ROOT / ".github/workflows/build-apk.yml").read_text()
    workflow = yaml.safe_load(text)
    assert workflow["permissions"] == {"contents": "read"}
    assert "|| true" not in text


def test_backup_script_and_runbook_exist():
    script = REPO_ROOT / "scripts/backup.sh"
    assert script.exists()
    assert script.stat().st_mode & stat.S_IXUSR
    text = script.read_text()
    assert "pg_dump" in text
    assert "mc mirror" in text
    assert "sha256sum" in text
    # Secrets must never be printed by the backup script.
    assert "set -x" not in text
    runbook = (REPO_ROOT / "docs/runbook.md").read_text()
    for section in ("备份", "恢复", "回滚", "密钥轮换", "RAG seed", "限流"):
        assert section in runbook, section


def _make_client(tmp_path):
    engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'ops.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    settings = Settings(
        database_url=f"sqlite+pysqlite:///{tmp_path / 'ops.db'}",
        jwt_secret="test-jwt-secret-value-at-least-32-chars",
        ai_enabled=False,
    )
    return TestClient(create_app(settings=settings, auth_engine=engine)), engine


def test_request_id_header_and_structured_access_log(tmp_path, caplog):
    client, engine = _make_client(tmp_path)
    with client, caplog.at_level(logging.INFO):
        response = client.get("/api/v1/health", headers={"X-Request-ID": "req-abc-123"})
        assert response.headers["X-Request-ID"] == "req-abc-123"
        generated = client.get("/api/v1/health")
        assert generated.headers["X-Request-ID"]
    engine.dispose()
    access = [
        json.loads(record.getMessage())
        for record in caplog.records
        if record.getMessage().startswith("{")
    ]
    http_logs = [entry for entry in access if entry.get("event") == "http_request"]
    assert http_logs
    assert http_logs[0]["request_id"] == "req-abc-123"
    assert http_logs[0]["path"] == "/api/v1/health"
    assert http_logs[0]["status"] == 200
    assert "duration_ms" in http_logs[0]


def test_ai_call_log_has_metadata_without_content(caplog):
    secret_text = "这是私密倾诉内容不应进日志"

    def transport(_request, _timeout):
        return json.dumps(
            {
                "choices": [{"message": {"content": "好的，我陪你。"}}],
                "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18},
            }
        ).encode()

    router = AIProviderRouter(
        Settings(
            _env_file=None,
            ai_enabled=True,
            deepseek_api_key="test-key",
        ),
        transport=transport,
    )
    with caplog.at_level(logging.INFO):
        result = router.chat("primary", [{"role": "user", "content": secret_text}])
    assert result.content
    ai_logs = [
        json.loads(record.getMessage())
        for record in caplog.records
        if record.getMessage().startswith("{")
        and json.loads(record.getMessage()).get("event") == "ai_call"
    ]
    assert ai_logs
    entry = ai_logs[-1]
    assert entry["provider"] == "deepseek"
    assert entry["outcome"] == "ok"
    assert entry["total_tokens"] == 18
    assert "latency_ms" in entry
    assert secret_text not in caplog.text
    assert "好的，我陪你" not in caplog.text


def test_rag_retriever_returns_nothing_below_relevance_threshold(tmp_path):
    engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'rag.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)
    retriever = KnowledgeRetriever(session_factory=session_factory, router=None)
    # Unrelated query: at most stray bigram hits, below the relevance floor.
    cards = retriever.retrieve(skill="mamai-chat", query_text="我想吃火锅和奶茶", allow_film=True)
    assert cards == []
    engine.dispose()


def test_seed_prunes_stale_cards(tmp_path):
    engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'seed.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    with session_factory() as session:
        seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)
        session.add(
            KnowledgeCard(
                id="theory-removed-card",
                category="theory",
                title="已下线旧卡",
                source_work="Internal",
                region="general",
                work_type="book",
                conflict_tags=["silence_delay", "stonewalling"],
                applicable_skills=["mamai-chat"],
                reusability_score=5,
                card_payload={"core_insight": "旧卡不应继续被召回"},
                search_text="已下线旧卡",
                content_hash="stale",
                embedding=None,
            )
        )
        session.commit()
        report = seed_knowledge_cards(session, cards_dir=CARDS_DIR, skip_embeddings=True)
        assert report.deleted == 1
        remaining = session.scalars(select(KnowledgeCard.id)).all()
        assert "theory-removed-card" not in remaining
        assert len(remaining) == report.total_cards
    engine.dispose()
