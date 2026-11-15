# Prototype Task 04: Build the AI Emotion Capsule flow

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Build text and simulated voice input, a recording state, generation progress, editable AI result, copy, regenerate, and send states using fixtures.

## Acceptance Criteria

- [ ] The user can switch between text and voice input without losing text already entered.
- [ ] Simulated recording shows elapsed time, waveform or level feedback, stop, and cancel states.
- [ ] Generation exposes loading, failure, retry, and success states.
- [ ] The generated result is editable and copied or sent only after an explicit action.
- [ ] The layout avoids treating every section as an identical rounded card.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: run text and simulated voice paths, force failure, retry, edit, copy, and send.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app/emotion/capsule/`
- `apps/mobile/app/emotion/capsule-result/`
- `apps/mobile/src/emotionCapsule/`
- `apps/mobile/src/__tests__/emotionCapsule.test.tsx`
- `apps/mobile/src/fixtures/capsules.ts`

## Estimated Scope

Medium: approximately 5 focused files.
