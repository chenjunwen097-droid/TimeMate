# Prototype Task 03: Build the Emotion Card flow

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Build emotion selection, optional note and image placeholders, card preview, saving, and sending states using fixtures. The preview should be the memorable visual moment of this flow.

## Acceptance Criteria

- [ ] The user can select one primary emotion and see the selection change the preview.
- [ ] The note field supports adding and editing text with a remaining-character indication.
- [ ] Preview uses a composed fixed-template card rather than an unstructured stack of generic cards.
- [ ] Save and send actions expose distinct success feedback while remaining fixture-only.
- [ ] Empty emotion and overlong text states are handled clearly.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: complete the flow, edit after preview, save, send, and return to Home.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app/emotion/card/`
- `apps/mobile/app/emotion/card-preview/`
- `apps/mobile/src/emotionCard/`
- `apps/mobile/src/__tests__/emotionCard.test.tsx`
- `apps/mobile/src/fixtures/emotions.ts`

## Estimated Scope

Medium: approximately 5 focused files.
