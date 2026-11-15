# Task 10: Add the two-user conversation screen

Type: task
Status: ready-for-human
Blocked by: 05, 09

## Description

Build the Couple Conversation screen with chronological messages, pagination, send states, live delivery, retry behavior, and the `+` entry needed by Private Vent.

## Acceptance Criteria

- [x] Both users can exchange and reload ordinary text messages.
- [x] A failed send remains visible with a retry action and never appears as successfully delivered.
- [x] Live receipt updates the list without duplicating a reloaded message.
- [x] The composer preserves unsent text when navigating away and back.
- [x] The `+` menu exposes a Private Vent entry.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (24 passed)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] Manual check: exchanged messages between two authenticated clients and restored both messages through REST after reconnecting.

## Dependencies

- Task 05
- Task 09

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/messages/`
- `apps/mobile/src/api/messages.ts`
- `apps/mobile/src/realtime/`
- `apps/mobile/src/__tests__/conversation.test.tsx`

## Estimated Scope

Medium: approximately 5 focused files.
