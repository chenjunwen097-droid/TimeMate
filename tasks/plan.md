# Implementation Plan: TimeMate Mobile Prototype Then Private Vent Backend

Source specs:
- `.scratch/private-vent/spec.md`
- `prd.md`
- `技术文档.md`
- `GLOSSARY.md`
- `docs/adr/0001` through `docs/adr/0015`
- `ui参考图.png` as an untracked visual input

Task trackers:
- Mobile prototype: `.scratch/mobile-prototype/issues/`
- Private Vent backend and integration: `.scratch/private-vent/issues/`

## Overview

Build and review a complete interactive mobile product prototype before creating any backend service. The prototype uses typed fixture data and local state to cover the ten reference screens plus Couple Conversation, Private Vent, Response Guidance, Partner Communication Status, and Understanding Feedback. After the prototype is accepted, build the minimum backend needed for the Private Vent journey, then replace fixture behavior with real APIs feature by feature.

Private Vent remains user-private and retains its four-part analysis, editable drafts, and communication guidance. It does not enter relationship monitoring, notify the partner, or provide dedicated safety detection or intervention. The broader relationship-monitoring Agent remains outside this first implementation plan.

## Architecture Decisions

- Use React Native with Expo and TypeScript for the mobile prototype and final application.
- Structure the prototype as a fixture-backed vertical product slice so every screen can be demonstrated without a running backend.
- Keep fixture repositories behind interfaces that can later be replaced by REST and WebSocket adapters.
- Use a monorepo with `apps/mobile` for the product and, in the backend phase, `apps/api` for FastAPI/Python.
- Follow the existing soft, light visual language from `ui参考图.png`, while making typography, spacing, and hierarchy more deliberate and less card-template dependent.
- Use email plus password for the first account backend, as approved.
- Keep Private Vent records scoped by `user_id`, not `couple_id`. A sent Expression Draft becomes a separate ordinary message copy.
- Put LLM, speech-to-text, and object-storage behavior behind interfaces. Deterministic fakes support tests; real provider credentials remain environment configuration.
- Use PostgreSQL for durable application data, Redis for ephemeral task/session state, and S3-compatible storage for transient audio when the backend phase begins.
- Use REST as the authoritative write path and WebSocket only for committed-message notifications.
- Implement no safety panel, Safety Event classification, emergency contact or hotline directory, location selection, grounding exercise, external escalation, or partner safety alert inside Private Vent.

## Task List

### Phase 1: Mobile Product Prototype

- [x] [Prototype Task 01](../.scratch/mobile-prototype/issues/01-prototype-foundation.md): Establish visual direction, typed fixtures, and the interactive app shell.
- [x] [Prototype Task 02](../.scratch/mobile-prototype/issues/02-home-navigation.md): Build Home, quick entries, brand treatment, and bottom navigation.
- [x] [Prototype Task 03](../.scratch/mobile-prototype/issues/03-emotion-card-flow.md): Build the Status Card selection, photo, preview, and publication states.
- [x] [Prototype Task 04](../.scratch/mobile-prototype/issues/04-emotion-capsule-flow.md): Build Emotion Capsule input, recording, generation, editing, and result states.
- [x] [Prototype Task 05](../.scratch/mobile-prototype/issues/05-emotion-records.md): Build Emotion Tags, Diary, and Emotion Asset Library.
- [x] [Prototype Task 06](../.scratch/mobile-prototype/issues/06-sandbox-messages.md): Build the Relationship Sandbox entry and Message Center.
- [x] [Prototype Task 07](../.scratch/mobile-prototype/issues/07-conversation-communication-supports.md): Build Couple Conversation, Partner Communication Status, and Understanding Feedback.
- [x] [Prototype Task 08](../.scratch/mobile-prototype/issues/08-private-vent-text.md): Build Private Vent text reflection, four dimensions, and Expression Drafts.
- [x] [Prototype Task 09](../.scratch/mobile-prototype/issues/09-private-vent-voice.md): Build recording, transcription, retry, and transcript-editing states.
- [x] [Prototype Task 10](../.scratch/mobile-prototype/issues/10-response-guidance.md): Build received-message Response Guidance and explicit draft transfer.
- [x] [Prototype Task 11](../.scratch/mobile-prototype/issues/11-prototype-review.md): Integrate all fixture flows and complete visual and interaction QA.
- [x] [Prototype Task 12](../.scratch/mobile-prototype/issues/12-reviewed-product-structure.md): Apply the reviewed Status Card, Common Memories, MaMai Chat, Explore, and navigation changes.

### Checkpoint: Prototype

- [x] Every PRD screen and agreed communication flow is reachable from fixture navigation.
- [x] Empty, loading, success, error, and long-content states are demonstrable.
- [x] Screenshots at phone width are reviewed for hierarchy, clipping, contrast, and touch targets.
- [x] No backend is required to run or review the prototype.
- [x] Human approval is required before backend work starts.

### Phase 2: Runnable Backend Foundation

- [x] [Task 01](../.scratch/private-vent/issues/01-api-runtime-foundation.md): Create the FastAPI walking skeleton.
- [x] [Task 02](../.scratch/private-vent/issues/02-mobile-runtime-foundation.md): Connect the approved prototype shell to backend health and environment configuration.
- [x] [Task 03](../.scratch/private-vent/issues/03-local-development-services.md): Add local PostgreSQL, Redis, object storage, and developer commands.

### Checkpoint: Backend Foundation

- [x] API tests and mobile checks pass.
- [x] The approved prototype starts against local backend configuration.
- [x] Local services start with one documented command.

### Phase 3: Identity And Pairing

- [x] [Task 04](../.scratch/private-vent/issues/04-account-authentication-api.md): Add email/password account persistence and authentication APIs.
- [x] [Task 05](../.scratch/private-vent/issues/05-mobile-account-access.md): Connect registration, login, session restoration, and logout to the prototype.
- [x] [Task 06](../.scratch/private-vent/issues/06-couple-invitation-api.md): Add single-use Couple invitation and pairing APIs.
- [x] [Task 07](../.scratch/private-vent/issues/07-couple-pairing-ui.md): Connect the prototype pairing flow.

### Checkpoint: Identity And Pairing

- [ ] Two users can register, log in, pair through one invitation, and restore their session.
- [ ] API authorization prevents non-members from reading Couple resources.
- [ ] Focused tests, type checks, and the mobile build pass.

### Phase 4: Couple Conversation

- [x] [Task 08](../.scratch/private-vent/issues/08-message-persistence-and-rest-api.md): Add message persistence and REST endpoints.
- [x] [Task 09](../.scratch/private-vent/issues/09-live-message-delivery.md): Add authenticated WebSocket delivery for committed messages.
- [x] [Task 10](../.scratch/private-vent/issues/10-couple-conversation-ui.md): Connect the approved conversation screen to messages and realtime delivery.

### Checkpoint: Couple Conversation

- [x] Two authenticated partners can exchange and reload ordinary text messages.
- [x] A committed message appears live for the online recipient.
- [x] Non-members receive no message data.

### Phase 5: Private Vent Text

- [x] [Task 11](../.scratch/private-vent/issues/11-private-vent-text-api.md): Add user-private reflection persistence, analysis provider, and draft generation.
- [ ] [Task 12](../.scratch/private-vent/issues/12-private-vent-text-ui.md): Connect the approved Private Vent text journey and explicit draft transfer.

### Checkpoint: Private Vent Text

- [ ] A user can enter a private reflection and receive four validated dimensions plus three editable drafts.
- [ ] No partner notification or Couple message exists before explicit draft send.
- [ ] Sending a draft creates an ordinary message copy.

### Phase 6: Private Vent Voice

- [ ] [Task 13](../.scratch/private-vent/issues/13-audio-intake-and-transcription.md): Add private audio intake, speech-to-text, and immediate source-audio deletion.
- [ ] [Task 14](../.scratch/private-vent/issues/14-private-vent-voice-ui.md): Connect the approved recording and transcription states.
- [ ] [Task 15](../.scratch/private-vent/issues/15-private-data-retention.md): Add retention and user-deletion jobs for transcripts, reflections, and drafts.

### Checkpoint: Private Vent Voice

- [ ] Voice input produces the same four-part private reflection as text input.
- [ ] Original audio is unavailable after successful transcription.
- [ ] Private content expires after 30 days unless deleted first.

### Phase 7: Response Guidance

- [ ] [Task 16](../.scratch/private-vent/issues/16-response-guidance-api.md): Add private Response Guidance for a selected received message.
- [ ] [Task 17](../.scratch/private-vent/issues/17-response-guidance-ui.md): Connect the approved guidance sheet, editing, and explicit send.

### Checkpoint: Response Guidance

- [ ] Guidance is private to its requester.
- [ ] The partner receives no notification when guidance is requested.
- [ ] The final reply is an independently stored ordinary message.

### Phase 8: Communication Status And Understanding Feedback

- [ ] [Task 18](../.scratch/private-vent/issues/18-partner-status-api.md): Add expiring Partner Communication Status APIs.
- [ ] [Task 19](../.scratch/private-vent/issues/19-partner-status-ui.md): Connect status selection, exact expiry display, extension, and clearing.
- [ ] [Task 20](../.scratch/private-vent/issues/20-understanding-feedback-api.md): Add latest-state Understanding Feedback APIs.
- [ ] [Task 21](../.scratch/private-vent/issues/21-understanding-feedback-ui.md): Connect feedback selection, revision, and withdrawal.

### Checkpoint: Communication Supports

- [ ] Statuses use the approved eight-hour default and 24-hour maximum.
- [ ] Status expiry creates no reminder or overdue prompt.
- [ ] Understanding Feedback shows no history, score, separate notification, or response task.

### Phase 9: Boundary Verification

- [ ] [Task 22](../.scratch/private-vent/issues/22-private-vent-boundary-verification.md): Add end-to-end privacy, retention, and communication-boundary tests.

### Checkpoint: Complete MVP

- [ ] The full Private Vent journey works with two backend-connected users.
- [ ] Every ADR boundary has an automated or documented manual verification.
- [ ] The product builds and all focused test suites pass.
- [ ] Human review approves the first implementation milestone.

## Risks And Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Prototype UI hardcodes backend assumptions | Medium | Keep all data behind fixture repository interfaces and preserve approved domain shapes. |
| Visual prototype becomes a set of disconnected mock screens | Medium | Use one scenario store and complete navigation paths, including back, cancel, retry, and send states. |
| Private Vent data accidentally joins relationship monitoring | High | Keep separate user-scoped tables and APIs; prohibit `couple_id` in Private Vent records. |
| Completion logic finishes before voice cleanup | High | Make transcription completion contingent on source-audio deletion and test idempotent retries. |
| Model output varies or omits a dimension | Medium | Use strict schemas, bounded retries, and deterministic fake providers for tests. |
| WebSocket delivery hides persistence failures | Medium | Persist first, then broadcast; clients reload from REST after reconnect. |
| Expiry tests become flaky around wall-clock time | Medium | Centralize an injectable clock and test exact boundaries. |
| Mobile dependency installation is blocked by package-cache permissions | Medium | Neutralize the cache path or request narrowly scoped install approval before prototype work. |
| Real LLM or STT credentials are unavailable | Medium | Ship provider interfaces and local fakes first; configure real adapters before release. |

## Resolved Planning Questions

- Account identifier: email plus password.
- First implementation order: complete and review the mobile prototype before creating backend services.

## Open Questions

- Real LLM and speech-to-text providers remain intentionally unspecified. This does not block the prototype or provider-interface implementation.

## Parallelization

- Prototype tasks 02-06 may proceed in parallel after the shared design system and scenario store from Task 01.
- Prototype tasks 08-10 share conversation entry points and require review after Task 07.
- Backend starts only after human approval of Prototype Task 11.
- Database migrations and shared API contracts remain sequential.
