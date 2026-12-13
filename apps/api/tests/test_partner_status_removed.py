"""沟通状态后端整体删除（UI v4 票 05）：接口 404、监测不再读取、迁移删表可升可降。"""

from __future__ import annotations

import importlib.util
import inspect
from pathlib import Path
from types import ModuleType

from alembic.config import Config as AlembicConfig
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from app.db import Base
from app.monitoring.sentinel import evaluate_window_sentinel
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]
VERSIONS_DIR = REPO_ROOT / "apps" / "api" / "alembic" / "versions"


def _load_migration(filename: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(filename[:-3], VERSIONS_DIR / filename)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_partner_status_endpoints_return_404(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "password": "correct horse battery staple"},
    )
    assert registered.status_code == 201
    headers = {"Authorization": f"Bearer {registered.json()['access_token']}"}

    assert client.get("/api/v1/partner-status", headers=headers).status_code == 404
    assert (
        client.put(
            "/api/v1/partner-status",
            headers=headers,
            json={"kind": "available"},
        ).status_code
        == 404
    )
    assert client.delete("/api/v1/partner-status", headers=headers).status_code == 404


def test_partner_status_table_not_in_model_metadata() -> None:
    assert "partner_communication_statuses" not in Base.metadata.tables


def test_sentinel_no_longer_accepts_partner_statuses() -> None:
    assert "partner_statuses" not in inspect.signature(evaluate_window_sentinel).parameters


def test_sentinel_other_signals_unchanged_without_status_input() -> None:
    calm = evaluate_window_sentinel(
        ["伴侣A：下班了吗记得吃饭", "伴侣B：刚开会，晚点回", "伴侣A：好那我等你"],
    )
    assert calm.state == "normal"
    assert calm.should_notify is False
    assert all("状态卡" not in signal for signal in calm.signals)
    assert "状态卡" not in calm.rolling_summary

    tense = evaluate_window_sentinel(
        [
            "伴侣A：你一直不回消息让我很委屈",
            "伴侣B：算了随便你吧，不想聊",
            "伴侣A：每次都是这样敷衍我",
            "伴侣B：别问了烦不烦",
        ],
        understanding_feedbacks=["need_clarification"],
    )
    assert tense.state == "conflict"
    assert tense.should_notify is True


def test_drop_partner_status_migration_upgrades_and_downgrades(tmp_path) -> None:
    alembic_cfg = AlembicConfig(str(REPO_ROOT / "apps" / "api" / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(REPO_ROOT / "apps" / "api" / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)
    heads = script.get_heads()
    assert len(heads) == 1 and heads[0] >= "0021_doll_light_tables"
    revision = script.get_revision("0021_doll_light_tables")
    assert revision is not None
    assert revision.down_revision == "0020_drop_partner_status"

    create_migration = _load_migration("0006_create_partner_communication_status.py")
    drop_migration = _load_migration("0020_drop_partner_communication_status.py")
    assert drop_migration.revision == "0020_drop_partner_status"
    assert drop_migration.down_revision == "0019_immersive_room_darkroom"

    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'migration.db'}")
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY)"))
        connection.execute(text("CREATE TABLE couples (id VARCHAR(36) PRIMARY KEY)"))
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            create_migration.upgrade()
        inspector = sa_inspect(connection)
        assert "partner_communication_statuses" in inspector.get_table_names()

        with Operations.context(context):
            drop_migration.upgrade()
        inspector = sa_inspect(connection)
        assert "partner_communication_statuses" not in inspector.get_table_names()

        with Operations.context(context):
            drop_migration.downgrade()
        inspector = sa_inspect(connection)
        assert "partner_communication_statuses" in inspector.get_table_names()
        columns = {
            column["name"] for column in inspector.get_columns("partner_communication_statuses")
        }
        assert columns == {
            "user_id",
            "couple_id",
            "kind",
            "created_at",
            "updated_at",
            "expires_at",
        }
        index_names = {
            index["name"] for index in inspector.get_indexes("partner_communication_statuses")
        }
        assert index_names == {
            "ix_partner_communication_statuses_couple_id",
            "ix_partner_communication_statuses_expires_at",
            "ix_partner_status_couple_expires",
        }
        foreign_keys = inspector.get_foreign_keys("partner_communication_statuses")
        assert {fk["referred_table"] for fk in foreign_keys} == {"users", "couples"}
    engine.dispose()
