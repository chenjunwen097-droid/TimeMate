from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy import DateTime, SmallInteger, String, Text, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import TypeDecorator, UserDefinedType

from app.db import Base


def format_pgvector(values: Sequence[float]) -> str:
    return json.dumps([float(item) for item in values], separators=(",", ":"))


class _PostgresVector(UserDefinedType[str]):
    cache_ok = True

    def __init__(self, dim: int = 1024) -> None:
        self.dim = dim

    def get_col_spec(self, **kw: Any) -> str:
        return f"vector({self.dim})"

    def bind_expression(self, bindvalue: Any) -> Any:
        return sa.cast(bindvalue, self)

    def column_expression(self, col: Any) -> Any:
        return sa.cast(col, sa.Text)


class EmbeddingVector(TypeDecorator[list[float]]):
    """Portable 1024-dim vector type: pgvector on PostgreSQL, JSON text on SQLite."""

    impl = sa.Text
    cache_ok = True

    def __init__(self, dim: int = 1024) -> None:
        super().__init__()
        self.dim = dim

    def load_dialect_impl(self, dialect: sa.Dialect) -> sa.types.TypeEngine[Any]:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(_PostgresVector(self.dim))
        return dialect.type_descriptor(sa.Text())

    def process_bind_param(self, value: Sequence[float] | None, dialect: sa.Dialect) -> str | None:
        if value is None:
            return None
        if len(value) != self.dim:
            raise ValueError(f"Expected {self.dim}-dimensional embedding, got {len(value)}")
        return format_pgvector(value)

    def process_result_value(self, value: Any, dialect: sa.Dialect) -> list[float] | None:
        if value is None:
            return None
        if isinstance(value, list):
            return [float(item) for item in value]
        parsed = json.loads(value)
        if not isinstance(parsed, list):
            raise ValueError("Stored embedding payload must be a JSON array")
        return [float(item) for item in parsed]


_JSON_VARIANT = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


class KnowledgeCard(Base):
    __tablename__ = "knowledge_cards"
    __table_args__ = (
        # Declared so autogenerate does not drop the migration-created
        # HNSW index (0014). PostgreSQL-only options are ignored elsewhere.
        sa.Index(
            "ix_knowledge_cards_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    category: Mapped[str] = mapped_column(String(24), index=True)
    title: Mapped[str] = mapped_column(String(200))
    source_work: Mapped[str] = mapped_column(String(200))
    region: Mapped[str] = mapped_column(String(32))
    work_type: Mapped[str] = mapped_column(String(32))
    conflict_tags: Mapped[list[str]] = mapped_column(_JSON_VARIANT, default=list)
    applicable_skills: Mapped[list[str]] = mapped_column(_JSON_VARIANT, default=list)
    reusability_score: Mapped[int] = mapped_column(SmallInteger, index=True)
    card_payload: Mapped[dict[str, Any]] = mapped_column(_JSON_VARIANT, default=dict)
    search_text: Mapped[str] = mapped_column(Text)
    content_hash: Mapped[str] = mapped_column(String(64), default="", server_default="")
    embedding: Mapped[list[float] | None] = mapped_column(EmbeddingVector(1024), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        onupdate=lambda: datetime.now(UTC),
    )
