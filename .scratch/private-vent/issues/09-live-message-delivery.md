# Task 09: Add authenticated live message delivery

Type: task
Status: ready-for-agent
Blocked by: 08

## Description

Add an authenticated WebSocket channel that broadcasts references to already-persisted messages and read events. Reconnecting clients recover missed state through the REST list endpoint.

## Acceptance Criteria

- [ ] Only authenticated members of the relevant Couple receive its events.
- [ ] The server sends no event before the corresponding database transaction commits.
- [ ] Duplicate or replayed client connections do not duplicate message records.
- [ ] A reconnect followed by REST reload reproduces the authoritative conversation.

## Verification

- [ ] `python -m pytest apps/api/tests/test_message_realtime.py -q`
- [ ] Manual check: connect two accounts, send from one, and confirm delivery to the other.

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
