# Backend Session Handoff

Date: 2026-11-15
Repository: `C:\Users\junwen\Documents\ChatGPT\ai情感产品`
Branch: `master`
Last commit: `e52bdb8 feat: add backend API foundation`

## Read First

1. `AGENTS.md` and `docs/agents/domain.md`.
2. `GLOSSARY.md`, `docs/adr/0016-status-cards-are-temporary-shared-states.md`, and `docs/adr/0017-common-memories-span-shared-emotional-artifacts.md`.
3. `tasks/plan.md` and backend issues `01-api-runtime-foundation.md`, `03-local-development-services.md`, and `04-account-authentication-api.md`.
4. `docs/handoffs/2026-11-15-mobile-prototype-delivery.md`.
5. Current Task 03 files listed under Working State before changing them.

## Delivered

- Mobile prototype is approved and committed.
- Home and Explore fit in one phone screen without page scrolling.
- Status Cards, Common Memories, MaMai Chat, source-specific Message routing, Emotion Capsule, and Diary revisions are complete.
- FastAPI foundation is committed with `/api/v1/health`, OpenAPI docs, environment settings, and consistent 404/422/500 error responses.

## Working State

Task 03 is complete in code but uncommitted:

- `apps/api/app/dependencies.py`
- `apps/api/tests/test_dependencies.py`
- `compose.yaml`
- `scripts/dev.ps1`
- updates to `README.md`, `apps/api/.env.example`, `apps/api/app/main.py`, `pyproject.toml`, `uv.lock`

Implemented behavior:

- `/api/v1/health/dependencies` reports database, Redis, and object storage readiness.
- Dependency checks are injectable for tests and do not expose credentials.
- Compose defines PostgreSQL, Redis, MinIO, persistent volumes, health checks, and bucket initialization.
- `scripts/dev.ps1` supports `config`, `up`, `down`, `reset`, and `logs`.

Verification already completed:

- `uv run pytest apps/api/tests -q`: 6 passed.
- `uv run ruff check apps/api`: passed.
- `uv run ruff format --check apps/api`: passed.
- `scripts/dev.ps1 config`: passed.

Docker Desktop was started and its engine became ready. `scripts/dev.ps1 up` was interrupted by the user before containers started. `docker compose ps` currently returns no running services.

## Commands

The repository path contains Chinese characters. Use an ASCII virtual environment and a workspace uv cache:

```powershell
$env:UV_CACHE_DIR = 'C:\Users\junwen\Documents\ChatGPT\ai情感产品\.uv-cache'
$env:UV_PROJECT_ENVIRONMENT = 'C:\Users\junwen\AppData\Local\Temp\timemate-api-venv'
uv sync
```

Continue Task 03:

```powershell
.\scripts\dev.ps1 up
.\scripts\dev.ps1 logs
```

Start the API:

```powershell
$env:UV_CACHE_DIR = 'C:\Users\junwen\Documents\ChatGPT\ai情感产品\.uv-cache'
$env:UV_PROJECT_ENVIRONMENT = 'C:\Users\junwen\AppData\Local\Temp\timemate-api-venv'
uv run uvicorn app.main:app --app-dir apps/api --port 8000
```

Then verify:

- `GET http://127.0.0.1:8000/api/v1/health`
- `GET http://127.0.0.1:8000/api/v1/health/dependencies`
- `GET http://127.0.0.1:8000/docs`

If the MinIO image tags in `compose.yaml` cannot be pulled, pin valid quay.io release tags before changing application code. The backend tests do not depend on live containers.

## Next Steps

1. Start the local services and verify `/api/v1/health/dependencies` returns HTTP 200 with all three dependencies ready.
2. Mark Task 03 complete in its issue and `tasks/plan.md`, then commit the Docker/dependency slice separately.
3. Start Task 04 with a failing auth test first:
   - register once with a valid email/password
   - login returns access and refresh tokens
   - refresh rotates tokens
   - logout invalidates the refresh token
   - current-user response contains no password material
4. Use SQLAlchemy, Alembic, Argon2 password hashing, and JWT tokens. Keep refresh-token reuse detection deterministic and tested.
5. Commit the auth API as its own version; mobile API integration follows in Task 05 after the backend contract is stable.

## Repository Constraints

- Keep `prd.md`, `技术文档.md`, and `ui参考图.png` untracked unless the user explicitly requests otherwise.
- Preserve the current uncommitted Task 03 files until they are reviewed and committed.
- Use test-first implementation for backend behavior.
- Commit one coherent backend slice at a time.
- Private Vent data is user-scoped and must not contain `couple_id`.
- Do not add a dedicated safety flow to Private Vent.
