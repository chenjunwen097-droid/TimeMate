# Implementation Plan: TimeMate Private Vent MVP

Source specs:
- `.scratch/private-vent/spec.md`
- `prd.md`
- `技术文档.md`
- `GLOSSARY.md`
- `docs/adr/0001` through `docs/adr/0015`

Task tracker: `.scratch/private-vent/issues/`

## Overview

Build the first runnable TimeMate implementation around the Private Vent user journey while delivering the minimum identity, Couple, and conversation capabilities it depends on. The sequence creates a working end-to-end slice after every few tasks: two users can create accounts, pair, exchange ordinary messages, open a private text or voice reflection, receive the four-part analysis and editable drafts, explicitly send a draft as ordinary text, request Response Guidance, share a time-bounded Partner Communication Status, and leave non-scored Understanding Feedback.

Private Vent remains user-private. It does not enter relationship monitoring, notify the partner, or provide dedicated safety detection or intervention. The broader ten-screen PRD and relationship-monitoring Agent are outside this first implementation plan.

## Architecture Decisions

- Use a monorepo with `apps/api` for FastAPI/Python and `apps/mobile` for React Native/Expo/TypeScript.
- Use PostgreSQL for durable application data, Redis for ephemeral task/session state, and an S3-compatible object store for uploaded audio. Docker Compose provides all three locally.
- Use REST as the authoritative write path and WebSocket only to notify clients about committed messages and relationship events.
- Keep Private Vent records scoped by `user_id`, not `couple_id`. A sent Expression Draft becomes a separate ordinary message copy and never retains a queryable Private Vent relationship.
- Put LLM, speech-to-text, and object-storage behavior behind interfaces. Deterministic fakes support automated tests and local development; real provider credentials remain environment configuration.
- Validate all model output with Pydantic and never persist an invalid analysis as a successful reflection.
- Store access and refresh credentials in the mobile secure store. Do not place model-provider keys in the mobile application.
- Treat expiration and deletion as server-authoritative time-based state. Use injectable clocks in tests and idempotent cleanup jobs.
- Implement no safety panel, Safety Event classification, emergency contact or hotline directory, location selection, grounding exercise, external escalation, or partner safety alert inside Private Vent.

## Task List

### Phase 1: Runnable Foundation

- [ ] [Task 01](../.scratch/private-vent/issues/01-api-runtime-foundation.md): Create the FastAPI walking skeleton.
- [ ] [Task 02](../.scratch/private-vent/issues/02-mobile-runtime-foundation.md): Create the Expo mobile walking skeleton.
- [ ] [Task 03](../.scratch/private-vent/issues/03-local-development-services.md): Add local PostgreSQL, Redis, object storage, and developer commands.

### Checkpoint: Foundation

- [ ] API tests and mobile checks pass.
- [ ] API is reachable from the mobile application.
- [ ] Local services start with one documented command.

### Phase 2: Identity And Pairing

- [ ] [Task 04](../.scratch/private-vent/issues/04-account-authentication-api.md): Add account persistence and authentication APIs.
- [ ] [Task 05](../.scratch/private-vent/issues/05-mobile-account-access.md): Add mobile registration, login, session restore, and logout.
- [ ] [Task 06](../.scratch/private-vent/issues/06-couple-invitation-api.md): Add single-use Couple invitation and pairing APIs.
- [ ] [Task 07](../.scratch/private-vent/issues/07-couple-pairing-ui.md): Add the mobile pairing flow.

### Checkpoint: Identity And Pairing

- [ ] Two users can register, log in, pair through one invitation, and restore their session.
- [ ] API authorization prevents non-members from reading Couple resources.
- [ ] Focused tests, type checks, and builds pass.

### Phase 3: Couple Conversation

- [ ] [Task 08](../.scratch/private-vent/issues/08-message-persistence-and-rest-api.md): Add message persistence and REST endpoints.
- [ ] [Task 09](../.scratch/private-vent/issues/09-live-message-delivery.md): Add authenticated WebSocket delivery for committed messages.
- [ ] [Task 10](../.scratch/private-vent/issues/10-couple-conversation-ui.md): Add the two-user conversation screen and composer.

### Checkpoint: Couple Conversation

- [ ] Two authenticated partners can exchange and reload ordinary text messages.
- [ ] A committed message appears live for the online recipient.
- [ ] Non-members receive no message data.

### Phase 4: Private Vent Text

- [ ] [Task 11](../.scratch/private-vent/issues/11-private-vent-text-api.md): Add user-private reflection persistence, analysis provider, and draft generation.
- [ ] [Task 12](../.scratch/private-vent/issues/12-private-vent-text-ui.md): Add the Private Vent text journey and explicit draft transfer.

### Checkpoint: Private Vent Text

- [ ] A user can enter a private reflection and receive four validated dimensions plus three editable drafts.
- [ ] No partner notification or Couple message exists before explicit draft send.
- [ ] Sending a draft creates an ordinary message copy.

### Phase 5: Private Vent Voice

- [ ] [Task 13](../.scratch/private-vent/issues/13-audio-intake-and-transcription.md): Add encrypted audio intake, speech-to-text, and immediate source-audio deletion.
- [ ] [Task 14](../.scratch/private-vent/issues/14-private-vent-voice-ui.md): Add recording, upload, and transcription states.
- [ ] [Task 15](../.scratch/private-vent/issues/15-private-data-retention.md): Add retention and user-deletion jobs for transcripts, reflections, and drafts.

### Checkpoint: Private Vent Voice

- [ ] Voice input produces the same four-part private reflection as text input.
- [ ] Original audio is unavailable after successful transcription.
- [ ] Private content expires after 30 days unless deleted first.

### Phase 6: Response Guidance

- [ ] [Task 16](../.scratch/private-vent/issues/16-response-guidance-api.md): Add private Response Guidance for a selected received message.
- [ ] [Task 17](../.scratch/private-vent/issues/17-response-guidance-ui.md): Add long-press guidance, editing, and explicit send.

### Checkpoint: Response Guidance

- [ ] Guidance is private to its requester.
- [ ] The partner receives no notification when guidance is requested.
- [ ] The final reply is an independently stored ordinary message.

### Phase 7: Communication Status And Understanding Feedback

- [ ] [Task 18](../.scratch/private-vent/issues/18-partner-status-api.md): Add expiring Partner Communication Status APIs.
- [ ] [Task 19](../.scratch/private-vent/issues/19-partner-status-ui.md): Add status selection, exact expiry display, extension, and clearing.
- [ ] [Task 20](../.scratch/private-vent/issues/20-understanding-feedback-api.md): Add latest-state Understanding Feedback APIs.
- [ ] [Task 21](../.scratch/private-vent/issues/21-understanding-feedback-ui.md): Add per-message feedback selection, revision, and withdrawal.

### Checkpoint: Communication Supports

- [ ] Statuses use the approved eight-hour default and 24-hour maximum.
- [ ] Status expiry creates no reminder or overdue prompt.
- [ ] Understanding Feedback shows no history, score, separate notification, or response task.

### Phase 8: Boundary Verification

- [ ] [Task 22](../.scratch/private-vent/issues/22-private-vent-boundary-verification.md): Add end-to-end privacy, retention, and communication-boundary tests.

### Checkpoint: Complete

- [ ] The full Private Vent journey works with two users.
- [ ] Every ADR boundary has an automated or documented manual verification.
- [ ] The product builds and the focused test suites pass.
- [ ] Human review approves the first implementation milestone.

## Risks And Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Private Vent data accidentally joins relationship monitoring | High | Keep separate user-scoped tables, APIs, and tests; prohibit `couple_id` in Private Vent records. |
| Completion logic finishes before voice cleanup | High | Make transcription completion contingent on source-audio deletion and test idempotent retries. |
| Model output varies or omits a dimension | Medium | Use strict schemas, retries with bounded attempts, and a deterministic fake provider for tests. |
| WebSocket delivery hides persistence failures | Medium | Persist first, then broadcast; clients reload from REST after reconnect. |
| Expiry tests become flaky around wall-clock time | Medium | Centralize an injectable clock and test exact boundaries. |
| Mobile dependency setup is blocked by local package-cache permissions | Medium | Resolve cache permissions during Task 02; do not change the application architecture around the sandbox issue. |
| Real LLM or STT credentials are unavailable | Medium | Ship provider interfaces and local fakes first; configure real adapters through environment variables before release. |

## Open Questions

- Plan assumes email plus password as the first account identifier. Confirm during plan approval or replace it before Task 04.
- Real LLM and speech-to-text providers are intentionally unspecified. Select them before a production-provider task; their absence does not block contract, UI, and fake-provider implementation.

## Parallelization

- Tasks 01 and 02 may start in parallel, but Task 02's health call verification needs Task 01's endpoint.
- After Task 10 establishes an authorized Couple conversation, Tasks 16 and 18 may develop in parallel.
- Task 22 runs only after all feature slices are present.
- Database migrations and shared API contracts remain sequential.
