import unittest

from tests import _bootstrap  # noqa: F401
from starlette.testclient import TestClient

from app.accounts import now, uid
from app.db import db, run
from app.main import app

base = "/api/v1/"


class RoomPrintsHonesty(unittest.TestCase):
    def setUp(self):
        run("delete from limits")
        db.commit()
        self.client = TestClient(app)
        self.a, self.b = self.signup(), self.signup()
        self.c = self.post("couples/join", self.b, self.post("couples/invite", self.a))["couple_id"]
        self.user = self.get("me", self.a)["user"]["id"]

    def post(self, path, user="", data=None, status=200):
        r = self.client.post(
            base + path,
            json=data or {},
            headers={"Authorization": "Bearer " + user, "Idempotency-Key": uid()},
        )
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def get(self, path, user):
        r = self.client.get(base + path, headers={"Authorization": "Bearer " + user})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def signup(self):
        email = uid() + "@demo.com"
        code = self.post("auth/register", data=dict(email=email, password="password123"))[
            "dev_code"
        ]
        return self.post("auth/verify", data=dict(email=email, code=code))["access_token"]

    def upload_key(self):
        key = f"{self.c}/{self.user}/image/{uid()}.jpg"
        run(
            "insert into uploads values(?,?,?,?,?,1)",
            key,
            self.user,
            self.c,
            100,
            now() + 300,
        )
        db.commit()
        return key

    def test_source_id_round_trips(self):
        key = self.upload_key()
        self.post(
            "room/prints",
            self.a,
            dict(
                wall_slot_index=2,
                photo_object_key=key,
                source_type="memory",
                source_id="card-9",
                note="hi",
            ),
        )
        photos = self.get("room", self.b)["photos"]
        self.assertEqual(photos[0]["source_id"], "card-9")

    def test_print_from_status_card_source_without_reupload(self):
        key = self.upload_key()
        card = self.post(
            "status-cards",
            self.a,
            dict(note="today", emotion="joy", photo_object_key=key),
        )
        self.post(
            "room/prints",
            self.a,
            dict(
                wall_slot_index=3,
                source_type="memory",
                source_id=card["id"],
                note="from memory",
            ),
        )
        photos = self.get("room", self.b)["photos"]
        self.assertEqual(photos[0]["photo_object_key"], key)
        self.assertEqual(photos[0]["source_id"], card["id"])

    def test_print_from_unknown_source_is_rejected(self):
        self.post(
            "room/prints",
            self.a,
            dict(wall_slot_index=3, source_type="memory", source_id="nope"),
            404,
        )

    def test_note_update_persists_and_404s_when_missing(self):
        key = self.upload_key()
        self.post(
            "room/prints",
            self.a,
            dict(wall_slot_index=1, photo_object_key=key, note="old"),
        )
        self.post("room/prints/note", self.b, dict(wall_slot_index=1, note="new note"))
        self.assertEqual(self.get("room", self.a)["photos"][0]["note"], "new note")
        self.post("room/prints/note", self.a, dict(wall_slot_index=9, note="x"), 404)
