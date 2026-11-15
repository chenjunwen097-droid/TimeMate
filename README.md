# TimeMate

TimeMate is a private emotional companion for two partners in a long-distance relationship. The mobile product prototype and the first backend foundation are now in place.

## Run The Prototype

```powershell
cd apps/mobile
npm install
npm run web
```

No API, database, provider key, or backend service is required.

## Verify

```powershell
cd apps/mobile
npm run typecheck
npm run lint
npm test
npx expo-doctor
npx expo export --platform web --output-dir dist
```

See [the prototype review](docs/prototype/mobile-prototype.md) for screen coverage, interaction checks, screenshots, and current boundaries.

## Run The API

The repository path contains Chinese characters, so this Windows workspace keeps the uv cache and virtual environment outside `.venv`.

```powershell
$env:UV_CACHE_DIR = (Join-Path $PWD '.uv-cache')
$env:UV_PROJECT_ENVIRONMENT = 'C:\Users\junwen\AppData\Local\Temp\timemate-api-venv'
uv sync
uv run uvicorn app.main:app --app-dir apps/api --port 8000
```

Open `http://127.0.0.1:8000/api/v1/health` or `http://127.0.0.1:8000/docs`.

```powershell
uv run pytest apps/api/tests -q
uv run ruff check apps/api
uv run ruff format --check apps/api
```

## Local Backend Services

The local stack provides PostgreSQL, Redis, and MinIO through `compose.yaml`.

```powershell
.\scripts\dev.ps1 config
.\scripts\dev.ps1 up
.\scripts\dev.ps1 logs
.\scripts\dev.ps1 down
```

`.\scripts\dev.ps1 reset` additionally removes the three local data volumes. Use it only when local data can be discarded.

For direct API runs, create a local environment file from the committed example:

```powershell
Copy-Item apps/api/.env.example .env
```

The API then reports dependency health at `/api/v1/health/dependencies`.

## Account Authentication

Apply the auth schema before using account endpoints:

```powershell
uv run alembic -c apps/api/alembic.ini upgrade head
```

The OpenAPI docs expose registration, login, refresh, logout, and current-user endpoints under `/api/v1/auth`. Passwords are stored as Argon2id hashes, and refresh tokens rotate on every use.
