# TimeMate Antigravity Handoff

日期：2026-11-20

## Read This First

This repository has passed human acceptance and two-axis `/code-review`, and its verified working-tree work has been committed cleanly on `master` (above `0d64cf5`) in logical explicit-path commits.

- Keep `prd.md`, `技术文档.md`, and `ui参考图.png` untouched and untracked/clean.
- Treat the current files and tests as authoritative.

Read only these files before changing product behavior:

1. This handoff.
2. `GLOSSARY.md`.
3. `docs/adr/0016-status-cards-are-temporary-shared-states.md`,
   `docs/adr/0017-common-memories-span-shared-emotional-artifacts.md`, and
   `docs/adr/0018-chat-message-interactions-and-capsule-sharing.md`.
4. `docs/verification/chat-composer-media-stt.md` and
   `docs/verification/status-cards.md`.

Load other specs only when their feature is being changed.

## Current Product State

Implemented and covered by tests:

- Email/password authentication, session restore, couple pairing, and profiles.
- Real-time couple chat with read receipts, quoting, edit, recall, delete-for-me, favorites, pagination, and retry.
- Text, image, file, Unicode sticker, voice, video, and Emotion Capsule messages.
- In-app image/video preview and voice playback.
- Status Cards with optional photos, 48-hour expiry, partner visibility, and Common Memories history.
- Emotion Capsules require a real recording and transcript before they can be generated or sent.
- A sent Emotion Capsule is both a chat message and the newest Common Memories item.
- Common Memories supports newest-first ordering, all/status/capsule/favorite filters, favorites, and confirmed removal.
- MaMai chat list, count badges, yellow plush avatar, brand mark, rounded active tab state, Doubao-style hold-to-record bar, and keyboard-safe composer.
- Couple chat composer supports Douyin-style voice/keyboard toggle with left/right screen-half upward slide (`cancel` red / `transcribe` blue), kept-mounted `TextInput` focus restore (`blur()` + `focus()` on `展开键盘`), cursor-preserving emoji insertion without unexpectedly popping the soft keyboard, jump-free panel/keyboard transitions, compact rounded-rectangle voice bubbles, video thumbnail cover + permanent minimal player, auto-scroll to latest bottom message on entry and send, and scroll-to-bottom unread badge.
- Camera capture modal puts close (`×`) and flip controls in the bottom control bar, enables live `Xs / 20s` timer + real-time circular shutter progress ring (`录像进度`), avoids disabling the shutter mid-hold, and safely resets camera readiness on retake.
- Emotion Capsule Screen 1 uses a bottom MaMai-style hold-to-record bar and strictly locks text/generation until a real voice transcript is present; Screen 2 (`capsule-result`) renders a read-only partner preview, resets draft state on send, and returns to Home.
- Status Cards reset draft state and return to Home on publish; tapping a Status Card under `你们的状态` on Home opens a read-only showcase modal (`状态卡片详情弹窗`) instead of jumping to the editor.
- Web compatibility (`react-native-web` safe `Keyboard` checks in `keyboardOverlap.ts`, `localStorage` session persistence in `tokenStorage.ts`, `:8001` API base URL in `apps/mobile/.env.local`).
- Confirmation dialogs for recall, delete, and Common Memory removal.

Latest full verification on 2026-11-20:

- Backend: `101 passed`.
- Mobile: `34 suites / 106 tests passed`.
- TypeScript, Expo lint (`0 errors, 0 warnings`), Ruff check/format, and Expo web production export passed.

Run it again before committing:

```powershell
.\scripts\verify.ps1
```

## Remaining Follow-ups (From Two-Axis Code Review)

Human real-device and web acceptance for the current feature set passed. Two-axis `/code-review` flagged two non-blocking follow-ups for the next polish pass:

1. **Media privacy & Common Memories signed URLs (`ADR-0018`)**: `apps/api/app/common_memories/service.py` / `router.py` should return short-lived signed `url`s on `CommonMemoryResponse.media` and omit raw `object_key` / `photo_object_key` fields from API responses (`status_cards`, `messages`, `common_memories`), and `apps/mobile/src/app/memories/index.tsx` should render Status Card photos and attachment previews.
2. **Sequential album upload & minor UX polish**: upload multi-selected album assets sequentially in `ConversationScreen.tsx` to guarantee order, show an `uploading` spinner in empty-draft voice-to-text mode in `MessageComposer.tsx`, and fix the `麦麦黄色玩偶头像` accessibility label placement in `UserAvatar.tsx`.

## Start The Stack

Local defaults are in `.env.example`, `apps/api/.env.example`, and
`apps/mobile/.env.example`. Create local copies; never commit `.env` or `.env.local`.

```powershell
Copy-Item .env.example .env
Copy-Item apps/mobile/.env.example apps/mobile/.env.local

docker compose up -d
uv sync
uv run alembic -c apps/api/alembic.ini upgrade head
uv run uvicorn app.main:app --app-dir apps/api --host 0.0.0.0 --port 8001
```

In a second terminal:

```powershell
npm --prefix apps/mobile install
npm --prefix apps/mobile run start -- --port 8091
```

Health checks:

```text
http://127.0.0.1:8001/api/v1/health
http://127.0.0.1:8001/api/v1/health/dependencies
http://127.0.0.1:8091/status
```

For the current Android phone setup:

```powershell
adb reverse tcp:8000 tcp:8001
adb reverse tcp:8001 tcp:8001
adb reverse tcp:8081 tcp:8091
adb reverse tcp:9000 tcp:9000
```

The STT server and SSH private key are intentionally excluded from the package.
Recover them from the original machine. The API expects:

```text
TIMEMATE_STT_BASE_URL=http://127.0.0.1:8002
TIMEMATE_STT_MODEL=sensevoice
TIMEMATE_STT_LANGUAGE=zh
TIMEMATE_STT_TIMEOUT_SECONDS=90
```

## Architecture

- `apps/api`: FastAPI, SQLAlchemy, Alembic, PostgreSQL, Redis, MinIO, WebSockets.
- `apps/mobile`: Expo React Native and Expo Router.
- `compose.yaml`: local PostgreSQL, Redis, and MinIO.
- `infra/funasr`: development STT container definition.
- `scripts/verify.ps1`: full repository quality gate.

High-value code:

- Message transport/UI: `apps/mobile/src/messages/`.
- Media upload: `apps/mobile/src/media/` and `apps/mobile/src/api/media.ts`.
- Message and Common Memories APIs: `apps/api/app/messages/` and `apps/api/app/common_memories/`.
- Status Cards: `apps/api/app/status_cards/` and `apps/mobile/src/statusCards/`.
- Speech-to-text: `apps/api/app/speech_to_text/` and `apps/mobile/src/speechToText/`.

## Guardrails

- Preserve the product meanings in `GLOSSARY.md` and accepted ADRs.
- Keep real speech as the source of Emotion Capsules and transcript-only STT.
- Keep sent Capsules and Status Cards as independent shared snapshots.
- Keep Common Memories newest-first and favorited across Status Cards, Capsules, and saved messages.
- Keep media object keys private; API responses return short-lived signed URLs.
- Keep confirmation dialogs for every destructive chat or memory action.
- Preserve the Android file-upload path: protected/content URI -> cache copy -> native binary upload -> cleanup.
- Preserve Android keyboard behavior: use the measured keyboard height for single-layer composer padding.

## Git And Commit Rules

- `prd.md`, `技术文档.md`, and `ui参考图.png` are reference-only files. Do not modify, delete, stage, or commit them.
- Stage explicit paths only.
- Do not run `git add .` or `git add -A`.
- Review the dirty worktree before creating commits.
- The old detailed staging proposal is in
  `.planning/2026-11-17-timemate-real-device-acceptance/commit-plan.md`;
  it needs one additional commit section for the 2026-11-18 native-upload,
  keyboard, and verification-script changes.

## Known Limitations

- MaMai conversation is still local prototype state and is not backend-persisted.
- Avatar customization uses preset icons/colors; custom photo upload is not implemented.
- The production/reproducible GGUF FunASR deployment is not fully captured in `infra/`.
- The 2 vCPU STT server takes about 12 seconds for 60 seconds of audio; the earlier 8-second P95 target is not met.

## Next Work Order

1. Run `git status --short --branch` and `git log -n 6 --oneline` to confirm clean `master` history.
2. Start or verify Docker, API (`:8001`), Expo Metro/Web (`:8091`), SSH STT tunnel (`:8002`), and `adb reverse`.
3. Optionally run `/retro` to capture session learnings into `AGENTS.md` / lint checks, or tackle the Common Memories signed-URL & sequential album-upload follow-ups using TDD.
4. Run `.\scripts\verify.ps1` after any changes and stage explicit paths only.
