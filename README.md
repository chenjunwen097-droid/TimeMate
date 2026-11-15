# TimeMate

TimeMate is a private emotional companion for two partners in a long-distance relationship. The mobile product prototype and the first backend foundation are now in place.

## Run The Prototype

```powershell
Copy-Item apps/mobile/.env.example apps/mobile/.env.local
cd apps/mobile
npm install
npm run web
```

The Home screen checks the backend and shows `API 正常`, `连接中`, or `服务不可用`. Web and the iOS simulator use `http://127.0.0.1:8000`; the Android emulator uses `http://10.0.2.2:8000`. For a physical device, set `EXPO_PUBLIC_API_BASE_URL` in `apps/mobile/.env.local` to the computer's LAN address.

No database, provider key, or backend service is required to review the fixture-backed prototype flows.

Email/password authentication is available from the mobile app. Native sessions are persisted with `expo-secure-store`; web sessions remain in memory only and are intentionally cleared by a full page reload. Profile contains the current account email and logout control.

## Verify

```powershell
.\scripts\verify.ps1
```

The verification script runs the backend and mobile suites, TypeScript, Expo lint, Ruff, formatting checks, and an Expo web production export.

See [the Private Vent boundary verification](docs/verification/private-vent.md) for the two-user journey, privacy evidence, database checks, ADR coverage, and current limitations. See [the prototype review](docs/prototype/mobile-prototype.md) for screen coverage, interaction checks, and screenshots.

## Run The API

The repository path contains Chinese characters, so this Windows workspace keeps the uv cache and virtual environment outside `.venv`.

```powershell
$env:UV_CACHE_DIR = (Join-Path $PWD '.uv-cache')
$env:UV_PROJECT_ENVIRONMENT = 'C:\Users\junwen\AppData\Local\Temp\timemate-api-venv'
uv sync
uv run uvicorn app.main:app --app-dir apps/api --host 0.0.0.0 --port 8000
```

Open `http://127.0.0.1:8000/api/v1/health` or `http://127.0.0.1:8000/docs`.
In development, the API accepts CORS requests only from loopback Expo origins.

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

Couple pairing endpoints live under `/api/v1/couples`. Invitations use a single-use six-digit code, expire after 24 hours, and store only an HMAC digest of the code. The database allows each user to belong to at most one active Couple.

After login, the mobile app checks the current Couple before opening the main shell. Unpaired users see invitation creation and redemption controls; active codes are restored when the pairing screen reopens. The creator's screen polls the pairing state and enters the main app automatically after the other user redeems the code.

Couple Conversation messages are available under `/api/v1/messages`. Sending requires a unique `Idempotency-Key` header, list endpoints use cursor pagination in chronological order, and message detail/read operations are restricted to the current Couple. Read events are stored separately from Partner Communication Status.
