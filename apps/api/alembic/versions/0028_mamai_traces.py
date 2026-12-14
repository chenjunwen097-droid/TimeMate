"""Create mamai_traces + mamai_trace_spans for offline evaluation.

Revision ID: 0028_mamai_traces
Revises: 0027_push_devices
Create Date: 2026-12-14

Private Vent never writes here (recorder-level exclusion). Identifiers are
hashed, free text redacted; retention cleanup runs from app.jobs.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0028_mamai_traces"
down_revision: str | None = "0027_push_devices"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "mamai_traces",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("scene_type", sa.String(length=48), nullable=False),
        sa.Column("skill", sa.String(length=64), nullable=False),
        sa.Column("prompt_version", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("user_hash", sa.String(length=64), nullable=True),
        sa.Column("couple_hash", sa.String(length=64), nullable=True),
        sa.Column("provider", sa.String(length=48), nullable=True),
        sa.Column("model", sa.String(length=96), nullable=True),
        sa.Column("degraded", sa.Boolean(), nullable=False),
        sa.Column("safety_triggered", sa.Boolean(), nullable=False),
        sa.Column("input_redacted", sa.Text(), nullable=True),
        sa.Column("output_redacted", sa.Text(), nullable=True),
        sa.Column("asr_ms", sa.Float(), nullable=True),
        sa.Column("ttft_ms", sa.Float(), nullable=True),
        sa.Column("generation_ms", sa.Float(), nullable=True),
        sa.Column("total_ms", sa.Float(), nullable=True),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("total_tokens", sa.Integer(), nullable=False),
        sa.Column("cost_estimate", sa.Float(), nullable=True),
        sa.Column("rag_cards_json", _JSON, nullable=False),
        sa.Column("memory_refs_json", _JSON, nullable=False),
        sa.Column("guardrail_hits_json", _JSON, nullable=False),
        sa.Column("relationship_events_json", _JSON, nullable=False),
        sa.Column("structured_output_json", _JSON, nullable=False),
        sa.Column("error_type", sa.String(length=96), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mamai_traces_scene_type", "mamai_traces", ["scene_type"])
    op.create_index("ix_mamai_traces_skill", "mamai_traces", ["skill"])
    op.create_index("ix_mamai_traces_user_hash", "mamai_traces", ["user_hash"])
    op.create_index("ix_mamai_traces_created_at", "mamai_traces", ["created_at"])
    op.create_index("ix_mamai_traces_scene_created", "mamai_traces", ["scene_type", "created_at"])
    op.create_index("ix_mamai_traces_prompt_version", "mamai_traces", ["prompt_version"])
    op.create_table(
        "mamai_trace_spans",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("trace_id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=96), nullable=False),
        sa.Column("provider", sa.String(length=48), nullable=True),
        sa.Column("model", sa.String(length=96), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("latency_ms", sa.Float(), nullable=True),
        sa.Column("ttft_ms", sa.Float(), nullable=True),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("detail_json", _JSON, nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["trace_id"], ["mamai_traces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mamai_trace_spans_trace_id", "mamai_trace_spans", ["trace_id"])
    op.create_index("ix_mamai_trace_spans_trace_kind", "mamai_trace_spans", ["trace_id", "kind"])


def downgrade() -> None:
    op.drop_index("ix_mamai_trace_spans_trace_kind", table_name="mamai_trace_spans")
    op.drop_index("ix_mamai_trace_spans_trace_id", table_name="mamai_trace_spans")
    op.drop_table("mamai_trace_spans")
    op.drop_index("ix_mamai_traces_prompt_version", table_name="mamai_traces")
    op.drop_index("ix_mamai_traces_scene_created", table_name="mamai_traces")
    op.drop_index("ix_mamai_traces_created_at", table_name="mamai_traces")
    op.drop_index("ix_mamai_traces_user_hash", table_name="mamai_traces")
    op.drop_index("ix_mamai_traces_skill", table_name="mamai_traces")
    op.drop_index("ix_mamai_traces_scene_type", table_name="mamai_traces")
    op.drop_table("mamai_traces")
