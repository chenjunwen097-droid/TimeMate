from app.main import create_app
from fastapi.testclient import TestClient


def test_health_reports_service_status() -> None:
    client = TestClient(create_app())

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "timemate-api",
        "version": "0.1.0",
    }


def test_unknown_route_uses_consistent_error_shape() -> None:
    client = TestClient(create_app())

    response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "not_found",
            "message": "Resource not found",
        }
    }


def test_unhandled_error_uses_consistent_error_shape() -> None:
    app = create_app()

    async def raise_error() -> None:
        raise RuntimeError("private failure detail")

    app.add_api_route("/__test__/unhandled", raise_error, methods=["GET"])
    client = TestClient(app, raise_server_exceptions=False)

    response = client.get("/__test__/unhandled")

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_error",
            "message": "An unexpected error occurred",
        }
    }
    assert "private failure detail" not in response.text


def test_openapi_docs_are_available() -> None:
    client = TestClient(create_app())

    assert client.get("/docs").status_code == 200


def test_cors_preflight_allows_loopback_expo_origin() -> None:
    client = TestClient(create_app())

    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://127.0.0.1:8082",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:8082"


def test_cors_preflight_allows_message_idempotency_header() -> None:
    client = TestClient(create_app())

    response = client.options(
        "/api/v1/messages",
        headers={
            "Origin": "http://127.0.0.1:8081",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,idempotency-key",
        },
    )

    assert response.status_code == 200
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed_headers
    assert "content-type" in allowed_headers
    assert "idempotency-key" in allowed_headers


def test_cors_preflight_rejects_unapproved_origin() -> None:
    client = TestClient(create_app())

    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
