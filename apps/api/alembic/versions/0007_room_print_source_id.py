from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    # Darkroom prints remember which memory/status card they came from so
    # the wall can mark duplicates and trace provenance. Guarded because
    # 0001 replays the current schema.sql on fresh databases.
    op.execute("ALTER TABLE room_darkroom_prints ADD COLUMN IF NOT EXISTS source_id text")


def downgrade():
    raise RuntimeError("Restore a pre-migration backup")
