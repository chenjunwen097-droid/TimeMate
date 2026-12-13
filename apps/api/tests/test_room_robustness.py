import io
from datetime import UTC, datetime, timedelta

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.models import Couple, CoupleMember, RoomDarkroomPrint, StatusCard, User
from app.room.negative import render_film_negative_webp
from app.room.schemas import CreateDarkroomPrintRequest
from app.room.service import RoomService
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

T0 = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)


def jpeg_bytes(w=64, h=48):
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (40, 110, 210)).save(buf, format="JPEG")
    return buf.getvalue()


class FakeStorage:
    def __init__(self):
        self.objects = {}
        self.puts = 0
        self.deleted = []

    def object_exists(self, *, object_key):
        return object_key in self.objects

    def get_bytes(self, *, object_key):
        return self.objects.get(object_key)

    def put_bytes(self, *, object_key, data, content_type):
        self.puts += 1
        self.objects[object_key] = data
        return True

    def delete_object(self, *, object_key):
        self.deleted.append(object_key)
        self.objects.pop(object_key, None)
        return True

    def create_download_url(self, *, object_key):
        return f"https://example.test/{object_key}"


@pytest.fixture
def env():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    session = factory()
    session.add_all(
        [
            User(id="alice", email="a@example.com", nickname="A", password_hash="x"),
            User(id="bob", email="b@example.com", nickname="B", password_hash="x"),
            Couple(id="c1", created_at=T0),
            CoupleMember(user_id="alice", couple_id="c1", joined_at=T0),
            CoupleMember(user_id="bob", couple_id="c1", joined_at=T0),
        ]
    )
    session.commit()
    storage = FakeStorage()
    svc = RoomService(session, clock=lambda: T0, media_storage=storage)
    yield session, svc, storage
    session.close()
    engine.dispose()


def test_negative_pixel_limit():
    # 9000x9000 = 81MP > cap; solid color compresses small
    with pytest.raises(ValueError):
        render_film_negative_webp(jpeg_bytes(9000, 9000))


def test_get_state_negative_generation_budget(env):
    session, svc, storage = env
    for i in range(12):
        key = f"shared-media/c1/photo{i}.jpg"
        storage.objects[key] = jpeg_bytes()
        session.add(
            StatusCard(
                id=f"card{i}",
                couple_id="c1",
                owner_id="alice",
                emotion="calm",
                note="hi",
                photo_object_key=key,
                has_photo=True,
                published_at=T0 - timedelta(hours=i),
                expires_at=T0 + timedelta(days=1),
            )
        )
    session.commit()
    alice = session.get(User, "alice")
    svc.get_state(alice)
    assert storage.puts <= 6


def test_delete_print_deletes_negative_object(env):
    session, svc, storage = env
    storage.objects["shared-media/c1/p.jpg"] = jpeg_bytes()
    alice = session.get(User, "alice")
    created = svc.create_print(
        alice,
        CreateDarkroomPrintRequest(
            source_type="status_card",
            source_id="card1",
            photo_object_key="shared-media/c1/p.jpg",
            caption="x",
        ),
    )
    record = session.query(RoomDarkroomPrint).one()
    negative_key = record.negative_object_key
    assert negative_key and negative_key in storage.objects
    svc.delete_print(alice, created.id)
    assert negative_key in storage.deleted
    assert negative_key not in storage.objects
    # source photo is shared, must not be deleted
    assert "shared-media/c1/p.jpg" in storage.objects
