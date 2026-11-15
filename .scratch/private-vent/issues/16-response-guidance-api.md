# Task 16: Add private Response Guidance

Type: task
Status: ready-for-human
Blocked by: 10

## Description

Add a private API that accepts one received Couple message, returns empathy, listening, and action suggestions, and optionally checks an edited draft for emotional acknowledgement, fact/guess separation, and a next step.

## Acceptance Criteria

- [x] The requester can generate guidance only for a received message in their active Couple Conversation.
- [x] Guidance includes distinct empathy, listening, and action strings that remain user-editable.
- [x] The provider separates observations from uncertain guesses and rejects output that claims the partner's hidden intent.
- [x] The requesting partner receives the transient result; the other partner receives no notification or event.
- [x] No final reply is created until the requester explicitly sends ordinary text.
- [x] Edited drafts can be privately checked for emotional acknowledgement, fact/guess separation, and a next step.
- [x] Non-members and members of another Couple receive the same non-disclosing `message_not_found` response.

## Verification

- [x] `uv run pytest apps/api/tests/test_response_guidance.py apps/api/tests/test_response_guidance_privacy.py -q` (8 passed)
- [x] `uv run pytest apps/api/tests -q` (62 passed)
- [x] `uv run ruff check apps/api`
- [x] `uv run ruff format --check apps/api`
- [x] Partner WebSocket received only a `pong` probe after successful generation, draft checking, and provider failure.
- [x] The message table stayed at the original received message until the requester explicitly sent an edited ordinary text reply.

## Dependencies

- Task 10

## Files Likely Touched

- `apps/api/app/models/response_guidance.py`
- `apps/api/app/response_guidance/`
- `apps/api/app/providers/text_analysis.py`
- `apps/api/tests/test_response_guidance.py`
- `apps/api/tests/test_response_guidance_privacy.py`

Guidance remains transient and is not persisted, so this task adds no database migration.

## Estimated Scope

Medium: approximately 5 focused files.
