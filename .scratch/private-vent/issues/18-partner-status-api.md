# Task 18: Add Partner Communication Status APIs

Type: task
Status: ready-for-human
Blocked by: 08

## Description

Add one optional current Partner Communication Status per user within a Couple. Support available, needs cooldown, temporarily unavailable, and reply-by time, with server-authoritative expiry and explicit clearing.

## Acceptance Criteria

- [x] A Couple member can create, replace, extend, or clear their current status.
- [x] Available, cooldown, and unavailable statuses default to eight hours and cannot exceed 24 hours from creation.
- [x] Reply-by requires a chosen future time no more than 24 hours away and expires at that time.
- [x] The response exposes the exact `expires_at` value.
- [x] Expiration creates no reminder, overdue state, score, message, or automatic escalation.
- [x] Both Couple members can read the active statuses; non-members are rejected.

## Verification

- [x] `uv run pytest apps/api/tests/test_partner_status.py apps/api/tests/test_partner_status_expiry.py -q` (5 passed)
- [x] `uv run pytest apps/api/tests -q` (67 passed)
- [x] `uv run ruff check apps/api`
- [x] `uv run ruff format --check apps/api`
- [x] Injected clock check: status remained active at 17:59:59 and disappeared at the exact 18:00:00 expiry.
- [x] Partner WebSocket received only a `pong` probe after status creation and expiry.
- [x] Alembic head advanced to `0006_partner_status`.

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
