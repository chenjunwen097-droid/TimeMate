# Prototype Task 10: Build Response Guidance

Type: task
Status: ready-for-agent
Blocked by: 07, 08

## Description

Add the received-message long-press action and private full-width bottom sheet for empathy, listening, and action guidance. The user can adopt, edit, replace, and explicitly send ordinary text.

## Acceptance Criteria

- [ ] Long-pressing a received message exposes a private ask-MaMai action.
- [ ] The bottom sheet presents three clearly distinct guidance approaches with loading and retry states.
- [ ] Selecting an approach fills an editable draft without sending.
- [ ] The draft check identifies emotional acknowledgement, fact-versus-guess separation, and next-step presence.
- [ ] Closing the sheet preserves or clearly discards edits according to an explicit user choice.
- [ ] Sending creates an ordinary fixture message with no MaMai label.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: request guidance, adopt and edit, close with changes, reopen, and send.

## Dependencies

- Task 07
- Task 08

## Files Likely Touched

- `apps/mobile/src/responseGuidance/`
- `apps/mobile/src/__tests__/responseGuidance.test.tsx`
- `apps/mobile/src/fixtures/responseGuidance.ts`
- `apps/mobile/app/conversation/`
- `apps/mobile/src/components/sheets/`

## Estimated Scope

Medium: approximately 5 focused files.
