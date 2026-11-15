# Prototype Task 09: Build Private Vent voice states

Type: task
Status: ready-for-human
Blocked by: 08

## Description

Add simulated microphone permission, recording, cancel, upload progress, transcription, failure, retry, and editable transcript states to Private Vent. It remains a prototype and records no real private audio.

## Acceptance Criteria

- [ ] The interface explains microphone use before showing a simulated permission state.
- [ ] Recording shows elapsed time, active level or waveform, stop, and cancel controls.
- [ ] Upload and transcription expose progress and an explicit retry state without losing unrelated text.
- [ ] A completed transcript transitions into the same four-part reflection flow as text input.
- [ ] Copy states that the original recording is transient and is not added to Emotion Assets.
- [ ] The flow contains no real safety behavior or external contact option.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: simulate permission denial, recording, cancel, upload failure, retry, transcript edit, and analysis.

## Dependencies

- Task 08

## Files Likely Touched

- `apps/mobile/app/private-vent/`
- `apps/mobile/src/privateVent/recorder.ts`
- `apps/mobile/src/__tests__/privateVentVoice.test.tsx`
- `apps/mobile/src/fixtures/privateVentVoice.ts`
- `apps/mobile/app.json`

## Estimated Scope

Medium: approximately 5 focused files.
