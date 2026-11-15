from app.main import create_app
from fastapi.testclient import TestClient


class FakeDependencyProbe:
    def __init__(self, results: dict[str, bool]) -> None:
        self.results = results

    def check(self) -> dict[str, bool]:
        return self.results


def test_dependency_health_reports_all_ready_services() -> None:
    app = create_app(
        dependency_probe=FakeDependencyProbe(
            {
                "database": True,
                "redis": True,
                "object_storage": True,
            }
        )
    )
    client = TestClient(app)

    response = client.get("/api/v1/health/dependencies")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "dependencies": {
            "database": "ready",
            "redis": "ready",
            "object_storage": "ready",
        },
    }


def test_dependency_health_reports_degraded_service_without_credentials() -> None:
    app = create_app(
        dependency_probe=FakeDependencyProbe(
            {
                "database": False,
                "redis": True,
                "object_storage": True,
            }
        )
    )
    client = TestClient(app)

    response = client.get("/api/v1/health/dependencies")

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "dependencies": {
            "database": "unavailable",
            "redis": "ready",
            "object_storage": "ready",
        },
    }
    assert "timemate-local" not in response.text
    assert "postgresql+psycopg" not in response.text
