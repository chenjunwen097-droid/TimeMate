# Task 13: Add audio intake and transcription

Type: task
Status: ready-for-agent
Blocked by: 11

## Description

Add private audio upload and speech-to-text processing for Private Vent. Uploaded source audio is access-controlled, used only for transcription, and deleted after a successful transcript is committed.

## Acceptance Criteria

- [ ] An authenticated user can request a time-limited upload target for an allowed audio type and size.
- [ ] A speech-to-text provider interface produces a transcript owned only by the requester.
- [ ] Successful transcription deletes the source audio object and records no reusable Media Asset.
- [ ] Failed transcription uses a bounded retry window and never exposes a public object URL.
- [ ] The resulting reflection uses the same four-dimension analysis and three-draft contract as text input.
- [ ] No safety classification or safety workflow runs on the transcript.

## Verification

- [ ] `python -m pytest apps/api/tests/test_private_vent_audio.py -q`
- [ ] `python -m pytest apps/api/tests/test_private_vent_audio_cleanup.py -q`
- [ ] Manual check: upload a recording, complete transcription, and confirm the source object is gone.

## Dependencies

- Task 11

## Files Likely Touched

- `apps/api/app/private_vent/audio.py`
- `apps/api/app/providers/speech_to_text.py`
- `apps/api/app/storage/`
- `apps/api/tests/test_private_vent_audio.py`
- `apps/api/tests/test_private_vent_audio_cleanup.py`

## Estimated Scope

Medium: approximately 5 focused files.
