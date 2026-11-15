# Task 14: Add the Private Vent voice journey

Type: task
Status: ready-for-human
Blocked by: 12, 13

## Description

Add microphone permission handling, recording, upload progress, transcription status, retry, and transition into the existing private reflection result.

## Acceptance Criteria

- [x] The application explains microphone use before requesting permission.
- [x] The user can cancel a recording before upload.
- [x] Upload and transcription failures provide retry without losing unrelated composer text.
- [x] A successful transcript appears in the private result alongside the four analysis dimensions and drafts.
- [x] The UI does not save a finished recording to the Emotion Asset Library or attach it to a partner message.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (34 passed)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] Verified record/cancel/retry/result/draft transfer with an injected recorder and real backend upload path. Device microphone hardware check was unavailable in this environment.

## Dependencies

- Task 12
- Task 13

## Files Likely Touched

- `apps/mobile/app/private-vent/`
- `apps/mobile/src/privateVent/recorder.ts`
- `apps/mobile/src/api/privateVent.ts`
- `apps/mobile/src/__tests__/privateVentVoice.test.tsx`
- `apps/mobile/app.json`

## Estimated Scope

Medium: approximately 5 focused files.
