# Task 17: Add the Response Guidance interface

Type: task
Status: ready-for-human
Blocked by: 10, 16

## Description

Add the received-message long-press action and private bottom sheet for guidance. The user may adopt, edit, replace, and explicitly send ordinary text.

## Acceptance Criteria

- [x] Long-pressing a received partner message exposes an Ask MaMai action.
- [x] Messages sent by the current user expose no Ask MaMai action.
- [x] Guidance opens in a private full-width bottom sheet with empathy, listening, and action choices.
- [x] Choosing an option populates an editable draft without sending it.
- [x] Manual edits can run the private guidance check.
- [x] The requesting user can retry generation failures without creating a message.
- [x] Closing and reopening the sheet preserves the local edited draft without repeating generation or emitting partner-facing state.
- [x] Moving the edited draft into the Composer does not send it; only the explicit ordinary message action writes through REST.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (39 passed, 11 suites)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] `npm --prefix apps/mobile run lint`
- [x] Response Guidance and transport focused tests (5 passed, 2 suites)
- [x] Automated check: request guidance, edit, close without sending, reopen with preserved draft, then send explicitly.
- [x] No guidance generation, draft check, close, or reopen calls the ordinary message write path; WebSocket remains limited to committed server events.

## Dependencies

- Task 10
- Task 16

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/responseGuidance/`
- `apps/mobile/src/api/responseGuidance.ts`
- `apps/mobile/src/__tests__/responseGuidance.test.tsx`
- `apps/mobile/src/messages/`

The former fixture-only `/guidance` screen was removed so the received-message bottom sheet is the single Response Guidance interface.

## Estimated Scope

Medium: approximately 5 focused files.
