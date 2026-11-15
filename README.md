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
