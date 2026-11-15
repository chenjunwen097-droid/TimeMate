# Mobile Prototype Delivery And Backend Handoff

Date: 2026-11-15
Repository: `C:\Users\junwen\Documents\ChatGPT\ai情感产品`
Latest prototype commit: `24e167d`

## Delivered

- React Native Expo prototype under `apps/mobile`.
- Fixture-backed navigation and interaction through the complete current mobile product structure.
- Fixed single-screen Home and Explore layouts with the floating navigation visible without page scrolling.
- Status Cards with photo selection, 48-hour active lifetime, replacement, and automatic Common Memories archival.
- Common Memories containing published Status Cards, sent Emotion Capsules, and saved Couple Conversation messages.
- Explore containing only Story Game, Relationship Sandbox, and Common Memories.
- Private MaMai Chat plus source-specific Message Center routing.
- Couple Conversation, Partner Communication Status, Understanding Feedback, Private Vent, and Response Guidance.

Review evidence lives in `docs/prototype/mobile-prototype.md`. All saved screen renders are in `docs/prototype/screenshots/`.

## Run And Verify

```powershell
cd apps/mobile
npm install
npm run web
```

```powershell
cd apps/mobile
npm run typecheck
npm run lint
npm test
npx expo-doctor
npx expo export --platform web --output-dir dist
```

The most recent verification completed with:

- TypeScript and ESLint passing.
- Four prototype tests passing.
- Expo Doctor `20/20`.
- Successful Web production export.
- Home and Explore reporting no page scroll at the prototype viewport.

## Product Boundaries

- Status Cards replace Emotion Cards. Each user has one active status, visible to both partners.
- Publishing archives immediately to Common Memories; the active status expires after 48 hours.
- Replacement or expiry never removes the Common Memories copy.
- Emotion Capsules enter Common Memories only after explicit sending.
- Private Vent retains four-dimension analysis and editable drafts, with no dedicated safety intervention.
- Private Vent content never enters Common Memories, MaMai Chat, relationship monitoring, or partner notifications.
- MaMai Chat, Pair Communication Status, and Understanding Feedback remain private communication supports rather than scores.

Authoritative definitions and decisions:

- `GLOSSARY.md`
- `.scratch/status-card/spec.md`
- `.scratch/common-memories/spec.md`
- `.scratch/mamai-chat/spec.md`
- `.scratch/mobile-navigation/spec.md`
- `.scratch/private-vent/spec.md`
- `docs/adr/`

## Backend Starting Point

The implementation plan is `tasks/plan.md`. Start with:

1. `Task 01`: FastAPI runtime, versioned health endpoint, consistent errors, and tests.
2. `Task 03`: PostgreSQL, Redis, S3-compatible storage, and local developer scripts.
3. `Task 04`: email/password account persistence and authentication APIs.

Do not connect model providers or implement relationship monitoring in the first backend slice. The prototype is the UI source of truth while mobile integration tasks are pending.

## Repository Constraints

- Preserve `prd.md`, `技术文档.md`, and `ui参考图.png` as untracked source inputs unless the user explicitly asks to track them.
- Use the local Markdown issue tracker under `.scratch/<feature>/issues/`.
- Keep commits atomic and update the relevant issue/plan checkboxes with the implementation.
- Private Vent tables and APIs are user-scoped; they must not carry `couple_id`.
- Shared Status Cards and Emotion Capsules are immutable once published or sent.
- No dedicated safety flow is part of Private Vent.
