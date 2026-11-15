# Task 18: Add Partner Communication Status APIs

Type: task
Status: ready-for-agent
Blocked by: 08

## Description

Add one optional current Partner Communication Status per user within a Couple. Support available, needs cooldown, temporarily unavailable, and reply-by time, with server-authoritative expiry and explicit clearing.

## Acceptance Criteria

- [ ] A Couple member can create, replace, extend, or clear their current status.
- [ ] Available, cooldown, and unavailable statuses default to eight hours and cannot exceed 24 hours from creation.
- [ ] Reply-by requires a chosen future time no more than 24 hours away and expires at that time.
- [ ] The response exposes the exact `expires_at` value.
- [ ] Expiration creates no reminder, overdue state, score, message, or automatic escalation.

## Verification

- [ ] `python -m pytest apps/api/tests/test_partner_status.py -q`
- [ ] `python -m pytest apps/api/tests/test_partner_status_expiry.py -q`
- [ ] Manual check: create each status and advance a test clock through expiry.

## Dependencies

- Task 08

## Files Likely Touched

- `apps/api/app/models/partner_status.py`
- `apps/api/app/partner_status/`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_partner_status.py`
- `apps/api/tests/test_partner_status_expiry.py`

## Estimated Scope

Medium: approximately 5 focused files.
