import unittest

from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Route
from starlette.testclient import TestClient

from app.cors import configure_cors


async def login_endpoint(request):
    return JSONResponse({"ok": True})


def make_app(env):
    app = Starlette(
        routes=[Route("/api/v1/auth/login", login_endpoint, methods=["POST"])],
    )
    configure_cors(app, env)
    return app


class ConfiguredCorsTest(unittest.TestCase):
    def test_configured_local_origin_can_preflight_login_and_authorized_requests(self):
        app = make_app({"TIMEMATE_CORS_ORIGINS": "http://localhost:8082"})
        with TestClient(app) as client:
            preflight = client.options(
                "/api/v1/auth/login",
                headers={
                    "Origin": "http://localhost:8082",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type,authorization",
                },
            )
            response = client.post(
                "/api/v1/auth/login",
                headers={
                    "Origin": "http://localhost:8082",
                    "Authorization": "Bearer test-token",
                    "Content-Type": "application/json",
                },
                json={},
            )

        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(
            preflight.headers.get("access-control-allow-origin"),
            "http://localhost:8082",
        )
        allowed_headers = preflight.headers.get("access-control-allow-headers", "").lower()
        self.assertIn("content-type", allowed_headers)
        self.assertIn("authorization", allowed_headers)
        self.assertIn("post", preflight.headers.get("access-control-allow-methods", "").lower())
        self.assertIsNone(preflight.headers.get("access-control-allow-credentials"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers.get("access-control-allow-origin"),
            "http://localhost:8082",
        )

    def test_unconfigured_origin_is_rejected(self):
        app = make_app({"TIMEMATE_CORS_ORIGINS": "https://app.example.com"})
        with TestClient(app) as client:
            response = client.options(
                "/api/v1/auth/login",
                headers={
                    "Origin": "http://localhost:8082",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )

        self.assertEqual(response.status_code, 400)
        self.assertIsNone(response.headers.get("access-control-allow-origin"))


if __name__ == "__main__":
    unittest.main()
