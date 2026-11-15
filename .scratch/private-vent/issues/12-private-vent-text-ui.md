# Task 12: Add the Private Vent text journey

Type: task
Status: ready-for-human
Blocked by: 10, 11

## Description

Add the private text entry surface, loading/error/result states, four-part reflection presentation, and the three editable drafts. A draft enters the Couple composer only after an explicit transfer and remains unsent until the existing send action.

## Acceptance Criteria

- [x] Private Vent opens without sending a Couple message or notifying the partner.
- [x] The result clearly separates the four analysis dimensions and marks them as private interpretation.
- [x] Each draft can be edited independently.
- [x] Choosing a draft places its text in the composer without sending it.
- [x] Sending after transfer creates an ordinary message with no MaMai label.
- [x] No safety panel, emergency action, or safety wording workflow appears.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (29 passed)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] Verified open/transfer/back/send behavior in the component journey and the real PostgreSQL message path.

## Dependencies

- Task 10
- Task 11

## Files Likely Touched

- `apps/mobile/app/private-vent/`
- `apps/mobile/src/privateVent/`
- `apps/mobile/src/api/privateVent.ts`
- `apps/mobile/src/__tests__/privateVentText.test.tsx`
- `apps/mobile/app/conversation/`

## Estimated Scope

Medium: approximately 5 focused files.
