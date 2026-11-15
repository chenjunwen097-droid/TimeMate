# Task 11: Add the Private Vent text reflection API

Type: task
Status: ready-for-agent
Blocked by: 10

## Description

Implement an authenticated, user-scoped Private Vent session for text input. A provider interface returns strict four-dimension analysis and three editable Expression Drafts. Private records never contain a Couple relationship, appear in message APIs, or trigger realtime partner events.

## Acceptance Criteria

- [ ] A user can submit private text and receive non-empty surface emotion, triggering event, possible need, and desired response fields.
- [ ] The response contains three distinct editable drafts: emotion-only, need with minimal event detail, and original content as text.
- [ ] Invalid provider output cannot be persisted as a successful reflection.
- [ ] Only the owner can read or delete a Private Vent session.
- [ ] Creating a reflection records a 30-day private expiry and emits no Couple message or partner notification.
- [ ] No Safety Event classification or dedicated safety behavior exists in this path.

## Verification

- [ ] `python -m pytest apps/api/tests/test_private_vent.py -q`
- [ ] `python -m pytest apps/api/tests/test_private_vent_privacy.py -q`
- [ ] Manual check: create a reflection and confirm no message, WebSocket partner event, or relationship evaluation is created.

## Dependencies

- Task 10

## Files Likely Touched

- `apps/api/app/models/private_vent.py`
- `apps/api/app/private_vent/`
- `apps/api/app/providers/text_analysis.py`
- `apps/api/tests/test_private_vent.py`
- `apps/api/tests/test_private_vent_privacy.py`

## Estimated Scope

Medium: approximately 5 focused files.
