# Task 15: Add Private Vent retention and deletion

Type: task
Status: ready-for-human
Blocked by: 13

## Description

Implement server-authoritative expiry and deletion for failed-audio retries, transcripts, reflections, and drafts. Keep sent Couple messages independent of their private source.

## Acceptance Criteria

- [x] Successful transcription cleanup is idempotent and completes before the attempt is marked successful.
- [x] Failed source audio is deleted after its bounded retry window.
- [x] Transcript, reflection, and drafts are deleted at their 30-day expiry.
- [x] A user can delete a private session immediately.
- [x] Deleting or expiring a private source does not alter an already sent Couple message.
- [x] No reminder or partner event is produced by expiry or deletion.

## Verification

- [x] `uv run pytest apps/api/tests/test_private_vent_retention.py apps/api/tests/test_private_vent_independent_message_copy.py -q` (3 passed)
- [x] `uv run pytest apps/api/tests -q` (54 passed)
- [x] `uv run ruff check apps/api`
- [x] `uv run ruff format --check apps/api`
- [x] Manual check: created and sent a draft, expired the private source with an injected clock, and reloaded the message as the partner.
- [x] Partner WebSocket received only an explicit `pong` probe after expiry; expiry and deletion emitted no partner event.
- [x] PostgreSQL cleanup removed the expired reflection while the sent message remained readable.

## Dependencies

- Task 13

## Files Likely Touched

- `apps/api/app/private_vent/retention.py`
- `apps/api/app/jobs.py`
- `apps/api/tests/test_private_vent_retention.py`
- `apps/api/tests/test_private_vent_independent_message_copy.py`
- `compose.yaml`

## Estimated Scope

Medium: approximately 5 focused files.
