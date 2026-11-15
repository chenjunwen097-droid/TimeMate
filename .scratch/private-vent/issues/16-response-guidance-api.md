# Task 16: Add private Response Guidance

Type: task
Status: ready-for-agent
Blocked by: 10

## Description

Add a private API that accepts one received Couple message, returns empathy, listening, and action suggestions, and optionally checks an edited draft for emotional acknowledgement, fact/guess separation, and a next step.

## Acceptance Criteria

- [ ] The requester can generate guidance only for a message in their active Couple Conversation.
- [ ] Guidance includes empathy, listening, and action options that remain user-editable.
- [ ] The provider distinguishes observations from guesses and never claims the partner's hidden intent.
- [ ] The requesting partner receives the result; the other partner receives no notification or event.
- [ ] No final reply is created until the requester explicitly sends ordinary text.

## Verification

- [ ] `python -m pytest apps/api/tests/test_response_guidance.py -q`
- [ ] `python -m pytest apps/api/tests/test_response_guidance_privacy.py -q`
- [ ] Manual check: request guidance as one partner and inspect the other partner's events and messages.

## Dependencies

- Task 10

## Files Likely Touched

- `apps/api/app/models/response_guidance.py`
- `apps/api/app/response_guidance/`
- `apps/api/app/providers/text_analysis.py`
- `apps/api/tests/test_response_guidance.py`
- `apps/api/tests/test_response_guidance_privacy.py`

## Estimated Scope

Medium: approximately 5 focused files.
