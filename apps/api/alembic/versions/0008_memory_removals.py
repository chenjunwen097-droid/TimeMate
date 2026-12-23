from alembic import op

revision = "0008"
down_revision = "0007"


def upgrade():
    # Per-user common-memory removals, persisted server-side so a removed
    # item stays removed across restarts and devices. Guarded because
    # 0001 replays the current schema.sql on fresh databases.
    op.execute(
        "CREATE TABLE IF NOT EXISTS memory_removals("
        "user_id text,memory_key text,removed_at bigint,"
        "primary key(user_id,memory_key))"
    )


def downgrade():
    raise RuntimeError("Restore a pre-migration backup")
