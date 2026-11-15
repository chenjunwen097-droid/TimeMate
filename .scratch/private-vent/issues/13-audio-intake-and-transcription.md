# Task 13: Add audio intake and transcription

Type: task
Status: ready-for-human
Blocked by: 11

## Description

Add private audio upload and speech-to-text processing for Private Vent. Uploaded source audio is access-controlled, used only for transcription, and deleted after a successful transcript is committed.

## Acceptance Criteria

- [x] An authenticated user can request a time-limited upload target for an allowed audio type and size.
- [x] A speech-to-text provider interface produces a transcript owned only by the requester.
- [x] Successful transcription deletes the source audio object and records no reusable Media Asset.
- [x] Failed transcription uses a bounded retry window and never exposes a public object URL.
- [x] The resulting reflection uses the same four-dimension analysis and three-draft contract as text input.
- [x] No safety classification or safety workflow runs on the transcript.

## Verification

- [x] `uv run pytest apps/api/tests/test_private_vent_audio.py -q` (4 passed)
- [x] `uv run pytest apps/api/tests/test_private_vent_audio_cleanup.py -q` (2 passed)
- [x] Manual check: uploaded through a real MinIO presigned URL, transcribed, and confirmed the source object returned 404.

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
