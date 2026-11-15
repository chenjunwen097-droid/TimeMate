# Task 10: Add the two-user conversation screen

Type: task
Status: ready-for-agent
Blocked by: 05, 09

## Description

Build the Couple Conversation screen with chronological messages, pagination, send states, live delivery, retry behavior, and the `+` entry needed by Private Vent.

## Acceptance Criteria

- [ ] Both users can exchange and reload ordinary text messages.
- [ ] A failed send remains visible with a retry action and never appears as successfully delivered.
- [ ] Live receipt updates the list without duplicating a reloaded message.
- [ ] The composer preserves unsent text when navigating away and back.
- [ ] The `+` menu exposes a Private Vent entry.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: exchange messages between two clients and restore after restart.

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
