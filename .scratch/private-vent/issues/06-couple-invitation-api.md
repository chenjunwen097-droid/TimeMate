# Task 06: Add single-use Couple invitation and pairing APIs

Type: task
Status: ready-for-agent
Blocked by: 04

## Description

Implement the Couple invitation lifecycle: creation, six-digit redemption, 24-hour expiry, single use, successful pairing, and current-Couple lookup.

## Acceptance Criteria

- [ ] An unpaired authenticated user can create one active invitation.
- [ ] Only a different unpaired user can redeem the invitation within 24 hours.
- [ ] Reuse, expiry, self-invitation, and already-paired failures have distinct safe error codes.
- [ ] Pair creation is atomic and a user cannot belong to more than one active Couple.

## Verification

- [ ] `python -m pytest apps/api/tests/test_couples.py -q`
- [ ] Manual check: pair two accounts and confirm the invitation can no longer be redeemed.

## Dependencies

- Task 04

## Files Likely Touched

- `apps/api/app/models/couple.py`
- `apps/api/app/couples/`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_couples.py`
- `apps/api/app/routes.py`

## Estimated Scope

Medium: approximately 5 focused files.
