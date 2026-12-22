"""Trace admin read API: token-gated, read-only, redacted metrics only."""

import json
import os
import unittest

from tests import _bootstrap  # noqa: F401
from starlette.testclient import TestClient

from app.accounts import now, uid
from app.db import db, run
from app.main import app

TOKEN = "test-trace-token-0123456789abcdef"


def seed(scene="mamai_chat", role="private_companion", age=0):
    trace_id = str(10**18 + int(uid()[:8], 16))
    metrics = dict(
        scene_type=scene,
        role_mode=role,
        skill="mamai-chat",
        prompt_version="mamai-chat@test",
        user_hash="abc123",
        input_redacted="今晚***",
        output_redacted="我在听***",
        provider="deepseek",
        degraded=False,
        guardrail_hits=[],
        elapsed_ms=123,
    )
    run(
        "insert into mamai_traces values(?,?,?,?)",
        trace_id,
        "user-x",
        json.dumps(metrics),
        now() + 7776000 - age,
    )
    run(
        "insert into mamai_trace_spans values(?,?)",
        trace_id,
        json.dumps(dict(kind="llm", name="mamai-chat", status="ok", latency_ms=123)),
    )
    db.commit()
    return trace_id


class TraceAdmin(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        os.environ["TRACE_ADMIN_TOKEN"] = TOKEN

    def tearDown(self):
        os.environ.pop("TRACE_ADMIN_TOKEN", None)

    def test_no_token_and_wrong_token_are_404(self):
        seed()
        self.assertEqual(self.client.get("/api/v1/internal/traces").status_code, 404)
        r = self.client.get(
            "/api/v1/internal/traces", headers={"X-Trace-Admin-Token": "wrong"}
        )
        self.assertEqual(r.status_code, 404)

    def test_unconfigured_token_is_404(self):
        os.environ.pop("TRACE_ADMIN_TOKEN", None)
        r = self.client.get(
            "/api/v1/internal/traces", headers={"X-Trace-Admin-Token": TOKEN}
        )
        self.assertEqual(r.status_code, 404)

    def test_list_detail_filter_and_limit_cap(self):
        a = seed(age=100)
        seed(scene="bilateral_relay", role="bilateral_relay", age=50)
        for i in range(5):
            seed(age=10 + i)
        h = {"X-Trace-Admin-Token": TOKEN}
        r = self.client.get("/api/v1/internal/traces?limit=1000", headers=h)
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertLessEqual(len(body["traces"]), 100)
        self.assertEqual(body["limit"], 100)
        # newest first
        times = [t["created_at"] for t in body["traces"]]
        self.assertEqual(times, sorted(times, reverse=True))
        # no raw user id exposure
        self.assertNotIn("user_id", body["traces"][0])
        r = self.client.get(
            "/api/v1/internal/traces?scene=bilateral_relay", headers=h
        )
        self.assertTrue(
            all(t["metrics"]["scene_type"] == "bilateral_relay" for t in r.json()["traces"])
        )
        r = self.client.get(f"/api/v1/internal/traces/{a}", headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["id"], a)
        self.assertEqual(r.json()["spans"][0]["kind"], "llm")
        r = self.client.get("/api/v1/internal/traces/nope", headers=h)
        self.assertEqual(r.status_code, 404)


if __name__ == "__main__":
    unittest.main()
