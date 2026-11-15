# Task 19: Add the Partner Communication Status interface

Type: task
Status: ready-for-human
Blocked by: 10, 18

## Description

Add the optional status selector inside the Couple Conversation, exact end-time display, countdown or timestamp refresh, extension, and immediate clearing.

## Acceptance Criteria

- [x] The user can choose any of the four approved statuses.
- [x] Reply-by requires selecting a future time within the 24-hour limit.
- [x] The interface always shows the exact expiry time rather than an ambiguous presence indicator.
- [x] The owner can clear or extend the status within the allowed maximum.
- [x] Expired statuses disappear without a reminder, overdue label, or moralized copy.
- [x] Both partners' active statuses can be displayed together with exact local end times.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (46 passed, 13 suites)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] `npm --prefix apps/mobile run lint`
- [x] Partner Status focused tests (7 passed, 2 suites)
- [x] Automated check: load, set, Reply-by, extend, clear, and automatic expiry.
- [x] Status interactions never call the ordinary message transport.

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
