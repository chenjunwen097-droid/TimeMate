# Task 01: Create the FastAPI walking skeleton

Type: task
Status: ready-for-human

## Description

Create the Python application foundation under `apps/api` with environment-based settings, versioned routing, structured error handling, and a health endpoint. The task establishes a stable backend entry point without implementing product behavior.

## Acceptance Criteria

- [x] The API starts on Python 3.12 and serves `GET /api/v1/health`.
- [x] Configuration comes from environment variables with a committed `.env.example` containing no secrets.
- [x] Unknown routes and unhandled errors return a consistent JSON error shape.
- [x] A focused health and error-shape test exists.

## Verification

- [x] `uv run pytest apps/api/tests/test_health.py -q`
- [x] `uv run uvicorn app.main:app --app-dir apps/api --port 8000`
- [x] Manual check: open `/api/v1/health` and `/docs`.

## Dependencies

None.

## Files Likely Touched

- `pyproject.toml`
- `apps/api/app/main.py`
- `apps/api/app/settings.py`
- `apps/api/tests/test_health.py`
- `apps/api/.env.example`

## Estimated Scope

Medium: approximately 5 focused files.
