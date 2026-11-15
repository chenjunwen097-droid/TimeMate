# Task 19: Add the Partner Communication Status interface

Type: task
Status: ready-for-agent
Blocked by: 10, 18

## Description

Add the optional status selector inside the Couple Conversation, exact end-time display, countdown or timestamp refresh, extension, and immediate clearing.

## Acceptance Criteria

- [ ] The user can choose any of the four approved statuses.
- [ ] Reply-by requires selecting a future time within the 24-hour limit.
- [ ] The interface always shows the exact expiry time rather than an ambiguous presence indicator.
- [ ] The owner can clear or extend the status within the allowed maximum.
- [ ] Expired statuses disappear without a reminder, overdue label, or moralized copy.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: create, extend, clear, and expire each status type.

## Dependencies

- Task 10
- Task 18

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/status/`
- `apps/mobile/src/api/partnerStatus.ts`
- `apps/mobile/src/__tests__/partnerStatus.test.tsx`
- `apps/mobile/src/messages/`

## Estimated Scope

Medium: approximately 5 focused files.
