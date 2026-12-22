from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade():
    # MaMai topic scoping: history is read per conversation_id so a new
    # topic never inherits the previous topic's context. Guarded because
    # 0001 replays the current schema.sql on fresh databases.
    op.execute(
        "ALTER TABLE assistant_messages ADD COLUMN IF NOT EXISTS conversation_id text"
    )


def downgrade():
    raise RuntimeError("Restore a pre-migration backup")
