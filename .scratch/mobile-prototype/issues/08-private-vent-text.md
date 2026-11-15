# Prototype Task 08: Build the Private Vent text journey

Type: task
Status: ready-for-agent
Blocked by: 07

## Description

Build the private reflection composer, four-part analysis, and three Expression Drafts. Maintain a calm private-space distinction from the shared conversation and support explicit draft transfer into the unsent composer.

## Acceptance Criteria

- [ ] Private Vent opens from the conversation `+` menu without adding a message or notification.
- [ ] The text composer supports normal, loading, error, and result states.
- [ ] The result exposes surface emotion, triggering event, possible need, and desired response as distinct readable sections.
- [ ] Three editable drafts cover emotion-only, need with minimal event detail, and original text.
- [ ] Choosing a draft fills the conversation composer without sending and preserves the drafted text if the user navigates back.
- [ ] No safety panel, safety classification, emergency action, or partner alert appears.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: complete the private flow, edit a draft, transfer it, navigate back, and send it.

## Dependencies

- Task 07

## Files Likely Touched

- `apps/mobile/app/private-vent/`
- `apps/mobile/src/privateVent/`
- `apps/mobile/src/__tests__/privateVentText.test.tsx`
- `apps/mobile/src/fixtures/privateVent.ts`
- `apps/mobile/app/conversation/`

## Estimated Scope

Medium: approximately 5 focused files.
