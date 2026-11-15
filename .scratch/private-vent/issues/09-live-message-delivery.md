# Task 09: Add authenticated live message delivery

Type: task
Status: ready-for-human
Blocked by: 08

## Description

Add an authenticated WebSocket channel that broadcasts references to already-persisted messages and read events. Reconnecting clients recover missed state through the REST list endpoint.

## Acceptance Criteria

- [x] Only authenticated members of the relevant Couple receive its events.
- [x] The server sends no event before the corresponding database transaction commits.
- [x] Duplicate or replayed client connections do not duplicate message records.
- [x] A reconnect followed by REST reload reproduces the authoritative conversation.

## Verification

- [x] `uv run pytest apps/api/tests/test_message_realtime.py -q` (7 passed)
- [x] Manual check: connect two accounts, send from one, and confirm delivery to the other. Verified `message.new` and authoritative REST detail retrieval against local PostgreSQL.

## Dependencies

- Task 08

## Files Likely Touched

- `apps/api/app/realtime/`
- `apps/api/app/messages/service.py`
- `apps/api/tests/test_message_realtime.py`
- `apps/api/app/routes.py`
- `apps/api/app/settings.py`

## Estimated Scope

Medium: approximately 5 focused files.
