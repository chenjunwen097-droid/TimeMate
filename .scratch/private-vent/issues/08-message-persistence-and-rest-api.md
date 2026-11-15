# Task 08: Add message persistence and REST endpoints

Type: task
Status: ready-for-human
Blocked by: 06

## Description

Add ordinary Couple Conversation text messages with paginated list, send, detail, and read-state endpoints. Enforce Couple membership on every operation.

## Acceptance Criteria

- [x] A Couple member can send a non-empty ordinary text message with an idempotency key.
- [x] Both members can list messages in chronological pages and fetch authorized details.
- [x] A non-member cannot send, list, read, or infer message existence.
- [x] A read event records the reader without turning Partner Communication Status into a read receipt.

## Verification

- [x] `python -m pytest apps/api/tests/test_messages.py -q`
- [x] `python -m pytest apps/api/tests/test_message_authorization.py -q`
- [x] Manual check: send and paginate messages through OpenAPI using both partner tokens.

## Dependencies

- Task 06

## Files Likely Touched

- `apps/api/app/models/message.py`
- `apps/api/app/messages/`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_messages.py`
- `apps/api/tests/test_message_authorization.py`

## Estimated Scope

Medium: approximately 5 focused files.
