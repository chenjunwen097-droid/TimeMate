# Task 04: Add account persistence and authentication APIs

Type: task
Status: ready-for-human
Blocked by: 03

## Description

Implement email/password registration, access and refresh tokens, current-user lookup, and logout invalidation. Store only password hashes and enforce the approved account boundary from the plan.

## Acceptance Criteria

- [x] A new email can register once with a validated password and receives a session token pair.
- [x] Login returns tokens for valid credentials and a generic failure for invalid credentials.
- [x] Refreshing rotates the token pair and logout prevents reuse.
- [x] Authenticated user lookup never returns password material.

## Verification

- [x] `python -m pytest apps/api/tests/test_auth.py -q`
- [x] `python -m pytest apps/api/tests/test_auth_security.py -q`
- [x] Manual check: register, inspect the database hash, log in, refresh, and log out through OpenAPI.

## Dependencies

- Task 03

## Files Likely Touched

- `apps/api/app/auth/`
- `apps/api/app/models/user.py`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_auth.py`
- `apps/api/tests/test_auth_security.py`

## Estimated Scope

Medium: approximately 5 focused files.
