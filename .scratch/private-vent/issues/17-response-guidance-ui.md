# Task 17: Add the Response Guidance interface

Type: task
Status: ready-for-agent
Blocked by: 10, 16

## Description

Add the received-message long-press action and private bottom sheet for guidance. The user may adopt, edit, replace, and explicitly send ordinary text.

## Acceptance Criteria

- [ ] Long-pressing a received partner message exposes an ask-MaMai action.
- [ ] Guidance opens in a private full-width bottom sheet with empathy, listening, and action choices.
- [ ] Choosing an option populates an editable composer draft without sending it.
- [ ] Manual edits can run the private guidance check.
- [ ] The requesting user can retry generation failures without creating a message.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: request guidance, edit, close without sending, reopen, then send explicitly.

## Dependencies

- Task 10
- Task 16

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/responseGuidance/`
- `apps/mobile/src/api/responseGuidance.ts`
- `apps/mobile/src/__tests__/responseGuidance.test.tsx`
- `apps/mobile/src/messages/`

## Estimated Scope

Medium: approximately 5 focused files.
