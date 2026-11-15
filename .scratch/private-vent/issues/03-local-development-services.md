# Task 03: Add local development services

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Add a reproducible local stack with PostgreSQL, Redis, and MinIO for S3-compatible private audio storage. Provide documented start, stop, reset, and API connectivity checks.

## Acceptance Criteria

- [ ] Docker Compose starts PostgreSQL, Redis, and MinIO with persistent local volumes.
- [ ] The API reports dependency health without exposing credentials.
- [ ] A documented command makes local service startup and shutdown predictable on Windows PowerShell.
- [ ] No development secret is committed outside the example environment file.

## Verification

- [ ] `docker compose config`
- [ ] `docker compose up -d`
- [ ] `python -m pytest apps/api/tests/test_dependencies.py -q`
- [ ] Manual check: `/api/v1/health/dependencies` reports all services ready.

## Dependencies

- Task 01

## Files Likely Touched

- `compose.yaml`
- `scripts/dev.ps1`
- `apps/api/app/dependencies.py`
- `apps/api/tests/test_dependencies.py`
- `README.md`

## Estimated Scope

Medium: approximately 5 focused files.
