# Task 15: Add Private Vent retention and deletion

Type: task
Status: ready-for-agent
Blocked by: 13

## Description

Implement server-authoritative expiry and deletion for failed-audio retries, transcripts, reflections, and drafts. Keep sent Couple messages independent of their private source.

## Acceptance Criteria

- [ ] Successful transcription cleanup is idempotent and completes before the attempt is marked successful.
- [ ] Failed source audio is deleted after its bounded retry window.
- [ ] Transcript, reflection, and drafts are deleted at their 30-day expiry.
- [ ] A user can delete a private session immediately.
- [ ] Deleting or expiring a private source does not alter an already sent Couple message.
- [ ] No reminder or partner event is produced by expiry or deletion.

## Verification

- [ ] `python -m pytest apps/api/tests/test_private_vent_retention.py -q`
- [ ] `python -m pytest apps/api/tests/test_private_vent_independent_message_copy.py -q`
- [ ] Manual check: create and send a draft, expire the source with a test clock, and reload the message.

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
