# Task 14: Add the Private Vent voice journey

Type: task
Status: ready-for-agent
Blocked by: 12, 13

## Description

Add microphone permission handling, recording, upload progress, transcription status, retry, and transition into the existing private reflection result.

## Acceptance Criteria

- [ ] The application explains microphone use before requesting permission.
- [ ] The user can cancel a recording before upload.
- [ ] Upload and transcription failures provide retry without losing unrelated composer text.
- [ ] A successful transcript appears in the private result alongside the four analysis dimensions and drafts.
- [ ] The UI does not save a finished recording to the Emotion Asset Library or attach it to a partner message.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: record, transcribe, retry a forced failure, and send one transcript-derived draft.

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
