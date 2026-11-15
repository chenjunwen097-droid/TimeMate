# TimeMate

TimeMate is a private emotional companion for two partners in a long-distance relationship. The current implementation milestone is a fixture-backed mobile product prototype; backend work is intentionally pending design review.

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
