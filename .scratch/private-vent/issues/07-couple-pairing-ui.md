# Task 07: Add the mobile Couple pairing flow

Type: task
Status: ready-for-human
Blocked by: 05, 06

## Description

Add invitation creation, shareable six-digit display, invitation redemption, expiry feedback, and the paired-state entry into the application.

## Acceptance Criteria

- [x] An unpaired user can create and view an active invitation.
- [x] The invited user can redeem a six-digit code and both users see the paired state.
- [x] Expired and invalid codes show actionable Chinese-language errors.
- [x] A paired user does not see invitation controls.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand`
- [x] `npm --prefix apps/mobile run typecheck`
- [x] Manual check: create an invitation on one session and redeem it from another.

## Dependencies

- Task 05
- Task 06

## Files Likely Touched

- `apps/mobile/app/pairing/`
- `apps/mobile/src/api/couples.ts`
- `apps/mobile/src/couples/`
- `apps/mobile/src/__tests__/pairing.test.tsx`
- `apps/mobile/app/_layout.tsx`

## Estimated Scope

Medium: approximately 5 focused files.
