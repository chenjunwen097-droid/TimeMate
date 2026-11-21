from collections.abc import Iterator

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.main import create_app
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker


@pytest.fixture
def auth_runtime(tmp_path) -> Iterator[tuple[TestClient, sessionmaker[Session]]]:
    database_path = tmp_path / "auth.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{database_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    settings = Settings(
        database_url=f"sqlite+pysqlite:///{database_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=False,
    )
    app = create_app(settings=settings, auth_engine=engine)

    with TestClient(app) as client:
        yield client, session_factory

    engine.dispose()
